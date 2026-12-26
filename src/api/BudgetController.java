package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import util.Databasehelper;

import java.io.IOException;
import java.sql.*;
import java.util.LinkedHashMap;
import java.util.Map;

public class BudgetController {

    public static class Handler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            String method = exchange.getRequestMethod().toUpperCase();
            switch (method) {
                case "GET" -> handleGet(exchange);
                case "POST", "PUT" -> handleUpsert(exchange);
                default -> JsonHelper.sendError(exchange, 405, "Method not allowed");
            }
        }

        private void handleGet(HttpExchange exchange) throws IOException {
            Map<String, String> params = JsonHelper.parseQuery(exchange);
            String email = params.get("email");
            if (email == null || email.isBlank()) {
                JsonHelper.sendError(exchange, 400, "email parameter required");
                return;
            }

            // Latest budget row per category
            Map<String, double[]> byCat = new LinkedHashMap<>();
            String sql = "SELECT budget_category, amount, remaining_budget FROM budget WHERE user_email = ? ORDER BY id ASC";

            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql)) {
                pstmt.setString(1, email);
                ResultSet rs = pstmt.executeQuery();
                while (rs.next()) {
                    String cat = rs.getString("budget_category");
                    if (cat == null || cat.isBlank()) continue;
                    double budget = rs.getDouble("amount");
                    double remaining = rs.getDouble("remaining_budget");
                    byCat.put(cat, new double[]{budget, remaining});
                }
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
                return;
            }

            StringBuilder json = new StringBuilder("[");
            boolean first = true;
            for (Map.Entry<String, double[]> entry : byCat.entrySet()) {
                if (!first) json.append(",");
                first = false;
                String cat = entry.getKey();
                double budget = entry.getValue()[0];
                double remaining = entry.getValue()[1];
                double spent = Math.max(0, budget - remaining);
                int progress = budget > 0 ? (int) ((spent / budget) * 100) : 0;

                json.append("{\"category\":").append(JsonHelper.jsonEscape(cat))
                        .append(",\"budget\":").append(JsonHelper.jsonNumber(budget))
                        .append(",\"spent\":").append(JsonHelper.jsonNumber(spent))
                        .append(",\"remaining\":").append(JsonHelper.jsonNumber(remaining))
                        .append(",\"progress\":").append(progress)
                        .append("}");
            }
            json.append("]");
            JsonHelper.sendJson(exchange, 200, json.toString());
        }

        private void handleUpsert(HttpExchange exchange) throws IOException {
            String pathCategory = JsonHelper.extractPathId(exchange, "/api/budgets");
            Map<String, String> params = JsonHelper.parseForm(exchange);
            String email = params.get("email");
            String category = (pathCategory != null && !pathCategory.isBlank()) ? pathCategory : params.get("category");
            String amountStr = params.get("amount");

            if (email == null || category == null || category.isBlank() || amountStr == null) {
                JsonHelper.sendError(exchange, 400, "email, category, and amount required");
                return;
            }

            double amount;
            try {
                amount = Double.parseDouble(amountStr);
            } catch (NumberFormatException e) {
                JsonHelper.sendError(exchange, 400, "Invalid amount");
                return;
            }
            if (amount < 0) {
                JsonHelper.sendError(exchange, 400, "Amount must be non-negative");
                return;
            }

            try (Connection conn = Databasehelper.connect()) {
                String checkSql = "SELECT id FROM budget WHERE user_email = ? AND LOWER(budget_category) = LOWER(?)";
                Integer existingId = null;
                try (PreparedStatement ps = conn.prepareStatement(checkSql)) {
                    ps.setString(1, email);
                    ps.setString(2, category.trim());
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) existingId = rs.getInt("id");
                }

                if (existingId != null) {
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE budget SET budget_category = ?, amount = ?, remaining_budget = ? WHERE id = ?")) {
                        ps.setString(1, category.trim());
                        ps.setDouble(2, amount);
                        ps.setDouble(3, amount);
                        ps.setInt(4, existingId);
                        ps.executeUpdate();
                    }
                } else {
                    try (PreparedStatement ps = conn.prepareStatement(
                            "INSERT INTO budget (user_email, budget_category, amount, remaining_budget) VALUES (?, ?, ?, ?)")) {
                        ps.setString(1, email);
                        ps.setString(2, category.trim());
                        ps.setDouble(3, amount);
                        ps.setDouble(4, amount);
                        ps.executeUpdate();
                    }
                }

                Databasehelper.logActivity(email, "SET_BUDGET",
                        "Set budget for " + category.trim() + ": PKR " + amount);

                String json = "{\"category\":" + JsonHelper.jsonEscape(category.trim())
                        + ",\"budget\":" + JsonHelper.jsonNumber(amount)
                        + ",\"message\":\"Budget saved\"}";
                JsonHelper.sendJson(exchange, 200, json);
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }
    }
}
