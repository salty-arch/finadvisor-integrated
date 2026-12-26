package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import util.Databasehelper;

import java.io.IOException;
import java.sql.*;
import java.time.LocalDate;
import java.util.Map;
import java.util.Set;

public class TransactionController {

    private static final Set<String> VALID_EXPENSE_CATS = Set.of("Food", "Transport", "Bills", "Shopping", "Other");
    private static final Set<String> VALID_INCOME_CATS = Set.of("Salary", "Freelance", "Other");

    private static String normalizeDate(String raw) {
        if (raw == null || raw.isBlank()) return LocalDate.now().toString();
        String trimmed = raw.trim();
        if (trimmed.length() >= 10 && trimmed.charAt(4) == '-' && trimmed.charAt(7) == '-') {
            return trimmed.substring(0, 10);
        }
        return LocalDate.now().toString();
    }

    private static String normalizeCategory(String type, String rawCat) {
        if (rawCat != null && !rawCat.isBlank()) {
            String trimmed = rawCat.trim();
            if ("income".equalsIgnoreCase(type)) {
                for (String c : VALID_INCOME_CATS) {
                    if (c.equalsIgnoreCase(trimmed)) return c;
                }
                return "Other";
            } else {
                for (String c : VALID_EXPENSE_CATS) {
                    if (c.equalsIgnoreCase(trimmed)) return c;
                }
                return "Other";
            }
        }
        return "income".equalsIgnoreCase(type) ? "Salary" : "Other";
    }

    private static String normalizeTitle(String type, String rawTitle, String category) {
        if (rawTitle != null && !rawTitle.isBlank()) return rawTitle.trim();
        if (category != null && !category.isBlank()) {
            return "income".equalsIgnoreCase(type) ? category + " income" : category + " expense";
        }
        return "income".equalsIgnoreCase(type) ? "Income entry" : "Expense entry";
    }

    public static class Handler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            String method = exchange.getRequestMethod().toUpperCase();
            switch (method) {
                case "GET" -> handleGet(exchange);
                case "POST" -> handlePost(exchange);
                case "PUT" -> handlePut(exchange);
                case "DELETE" -> handleDelete(exchange);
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

            StringBuilder sql = new StringBuilder(
                    "SELECT id, amount, type, date, title, category FROM amount WHERE user_email = ?");
            String month = params.get("month");
            String year = params.get("year");

            if (month != null && year != null) {
                sql.append(" AND strftime('%m', date) = ? AND strftime('%Y', date) = ?");
            } else if (year != null) {
                sql.append(" AND strftime('%Y', date) = ?");
            }
            sql.append(" ORDER BY date DESC, id DESC");

            StringBuilder json = new StringBuilder("[");
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql.toString())) {
                pstmt.setString(1, email);
                if (month != null && year != null) {
                    pstmt.setString(2, String.format("%02d", Integer.parseInt(month)));
                    pstmt.setString(3, year);
                } else if (year != null) {
                    pstmt.setString(2, year);
                }

                ResultSet rs = pstmt.executeQuery();
                boolean first = true;
                while (rs.next()) {
                    if (!first) json.append(",");
                    first = false;
                    int id = rs.getInt("id");
                    double amount = rs.getDouble("amount");
                    String type = rs.getString("type");
                    String date = normalizeDate(rs.getString("date"));
                    String cat = normalizeCategory(type, rs.getString("category"));
                    String title = normalizeTitle(type, rs.getString("title"), cat);

                    json.append("{\"id\":").append(JsonHelper.jsonEscape(String.valueOf(id)))
                            .append(",\"title\":").append(JsonHelper.jsonEscape(title))
                            .append(",\"category\":").append(JsonHelper.jsonEscape(cat))
                            .append(",\"type\":").append(JsonHelper.jsonEscape(type))
                            .append(",\"amount\":").append(JsonHelper.jsonNumber(amount))
                            .append(",\"date\":").append(JsonHelper.jsonEscape(date))
                            .append("}");
                }
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
                return;
            }

            json.append("]");
            JsonHelper.sendJson(exchange, 200, json.toString());
        }

        private void handlePost(HttpExchange exchange) throws IOException {
            Map<String, String> params = JsonHelper.parseForm(exchange);
            String email = params.get("email");
            String type = params.get("type");
            String amountStr = params.get("amount");
            String category = params.get("category");
            String title = params.get("title");
            String date = normalizeDate(params.get("date"));

            if (email == null || type == null || amountStr == null) {
                JsonHelper.sendError(exchange, 400, "email, type, and amount required");
                return;
            }

            double amount;
            try {
                amount = Double.parseDouble(amountStr);
            } catch (NumberFormatException e) {
                JsonHelper.sendError(exchange, 400, "Invalid amount");
                return;
            }
            if (amount <= 0) {
                JsonHelper.sendError(exchange, 400, "Amount must be positive");
                return;
            }

            String normType = type.toLowerCase();
            String normCat = normalizeCategory(normType, category);
            String normTitle = normalizeTitle(normType, title, normCat);

            try (Connection conn = Databasehelper.connect()) {
                if ("expense".equals(normType)) {
                    String update = "UPDATE budget SET remaining_budget = remaining_budget - ? WHERE user_email = ? AND LOWER(budget_category) = LOWER(?)";
                    try (PreparedStatement upstmt = conn.prepareStatement(update)) {
                        upstmt.setDouble(1, amount);
                        upstmt.setString(2, email);
                        upstmt.setString(3, normCat);
                        upstmt.executeUpdate();
                    }
                }

                String sql = "INSERT INTO amount (user_email, type, amount, date, title, category) VALUES (?, ?, ?, ?, ?, ?)";
                int newId = 0;
                try (PreparedStatement pstmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                    pstmt.setString(1, email);
                    pstmt.setString(2, normType);
                    pstmt.setDouble(3, amount);
                    pstmt.setString(4, date);
                    pstmt.setString(5, normTitle);
                    pstmt.setString(6, normCat);
                    pstmt.executeUpdate();
                    ResultSet keys = pstmt.getGeneratedKeys();
                    if (keys.next()) newId = keys.getInt(1);
                }

                Databasehelper.logActivity(email, "ADD_TRANSACTION",
                        "Added " + normType + " (" + normCat + "): " + normTitle + " — PKR " + amount);

                String json = "{\"id\":" + JsonHelper.jsonEscape(String.valueOf(newId))
                        + ",\"title\":" + JsonHelper.jsonEscape(normTitle)
                        + ",\"category\":" + JsonHelper.jsonEscape(normCat)
                        + ",\"type\":" + JsonHelper.jsonEscape(normType)
                        + ",\"amount\":" + JsonHelper.jsonNumber(amount)
                        + ",\"date\":" + JsonHelper.jsonEscape(date) + "}";
                JsonHelper.sendJson(exchange, 201, json);
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }

        private void handlePut(HttpExchange exchange) throws IOException {
            String pathId = JsonHelper.extractPathId(exchange, "/api/transactions");
            Map<String, String> params = JsonHelper.parseForm(exchange);
            if (pathId == null || pathId.isBlank()) pathId = params.get("id");
            String email = params.get("email");
            String type = params.get("type");
            String amountStr = params.get("amount");
            String category = params.get("category");
            String title = params.get("title");
            String date = normalizeDate(params.get("date"));

            if (pathId == null || email == null || type == null || amountStr == null) {
                JsonHelper.sendError(exchange, 400, "id, email, type, and amount required");
                return;
            }

            int id;
            double amount;
            try {
                id = Integer.parseInt(pathId);
                amount = Double.parseDouble(amountStr);
            } catch (NumberFormatException e) {
                JsonHelper.sendError(exchange, 400, "Invalid id or amount");
                return;
            }
            if (amount <= 0) {
                JsonHelper.sendError(exchange, 400, "Amount must be positive");
                return;
            }

            String normType = type.toLowerCase();
            String normCat = normalizeCategory(normType, category);
            String normTitle = normalizeTitle(normType, title, normCat);

            String sql = "UPDATE amount SET type = ?, amount = ?, date = ?, title = ?, category = ? WHERE id = ? AND user_email = ?";
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql)) {
                pstmt.setString(1, normType);
                pstmt.setDouble(2, amount);
                pstmt.setString(3, date);
                pstmt.setString(4, normTitle);
                pstmt.setString(5, normCat);
                pstmt.setInt(6, id);
                pstmt.setString(7, email);
                int rows = pstmt.executeUpdate();
                if (rows == 0) {
                    JsonHelper.sendError(exchange, 404, "Transaction not found");
                    return;
                }

                Databasehelper.logActivity(email, "UPDATE_TRANSACTION",
                        "Updated transaction #" + id + ": " + normTitle + " — PKR " + amount);

                String json = "{\"id\":" + JsonHelper.jsonEscape(String.valueOf(id))
                        + ",\"title\":" + JsonHelper.jsonEscape(normTitle)
                        + ",\"category\":" + JsonHelper.jsonEscape(normCat)
                        + ",\"type\":" + JsonHelper.jsonEscape(normType)
                        + ",\"amount\":" + JsonHelper.jsonNumber(amount)
                        + ",\"date\":" + JsonHelper.jsonEscape(date) + "}";
                JsonHelper.sendJson(exchange, 200, json);
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }

        private void handleDelete(HttpExchange exchange) throws IOException {
            String pathId = JsonHelper.extractPathId(exchange, "/api/transactions");
            Map<String, String> query = JsonHelper.parseQuery(exchange);
            if (pathId == null || pathId.isBlank()) pathId = query.get("id");
            String email = query.get("email");

            if (pathId == null || email == null || email.isBlank()) {
                JsonHelper.sendError(exchange, 400, "id and email required");
                return;
            }

            int id;
            try {
                id = Integer.parseInt(pathId);
            } catch (NumberFormatException e) {
                JsonHelper.sendError(exchange, 400, "Invalid id");
                return;
            }

            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(
                         "DELETE FROM amount WHERE id = ? AND user_email = ?")) {
                pstmt.setInt(1, id);
                pstmt.setString(2, email);
                int rows = pstmt.executeUpdate();
                if (rows == 0) {
                    JsonHelper.sendError(exchange, 404, "Transaction not found");
                    return;
                }
                Databasehelper.logActivity(email, "DELETE_TRANSACTION", "Deleted transaction #" + id);
                JsonHelper.sendSuccess(exchange, "Transaction deleted");
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }
    }
}
