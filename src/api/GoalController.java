package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import util.Databasehelper;

import java.io.IOException;
import java.sql.*;
import java.util.Map;

public class GoalController {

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
            String status = params.get("status");

            if (email == null || email.isBlank()) {
                JsonHelper.sendError(exchange, 400, "email parameter required");
                return;
            }

            StringBuilder sql = new StringBuilder(
                    "SELECT id, goal_type, category, amount, deadline, status FROM goals WHERE user_email = ?");
            if (status != null && !status.isEmpty() && !status.equals("all")) {
                sql.append(" AND status = ?");
            }
            sql.append(" ORDER BY deadline ASC, id DESC");

            StringBuilder json = new StringBuilder("[");
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql.toString())) {
                pstmt.setString(1, email);
                if (status != null && !status.isEmpty() && !status.equals("all")) {
                    pstmt.setString(2, status);
                }

                ResultSet rs = pstmt.executeQuery();
                boolean first = true;
                while (rs.next()) {
                    if (!first) json.append(",");
                    first = false;
                    json.append("{\"id\":").append(rs.getInt("id"))
                            .append(",\"goalType\":").append(JsonHelper.jsonEscape(rs.getString("goal_type")))
                            .append(",\"category\":").append(JsonHelper.jsonEscape(rs.getString("category")))
                            .append(",\"amount\":").append(JsonHelper.jsonNumber(rs.getDouble("amount")))
                            .append(",\"deadline\":").append(JsonHelper.jsonEscape(rs.getString("deadline")))
                            .append(",\"status\":").append(JsonHelper.jsonEscape(rs.getString("status")))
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
            String goalType = params.get("goal_type");
            if (goalType == null) goalType = params.get("goalType");
            String category = params.get("category");
            String amountStr = params.get("amount");
            String deadline = params.get("deadline");

            if (email == null || goalType == null || amountStr == null || deadline == null) {
                JsonHelper.sendError(exchange, 400, "email, goal_type, amount, and deadline required");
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

            String sql = "INSERT INTO goals (user_email, goal_type, category, amount, deadline, status) VALUES (?, ?, ?, ?, ?, 'active')";
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql, Statement.RETURN_GENERATED_KEYS)) {
                pstmt.setString(1, email);
                pstmt.setString(2, goalType);
                pstmt.setString(3, (category == null || category.isBlank()) ? null : category.trim());
                pstmt.setDouble(4, amount);
                pstmt.setString(5, deadline);
                pstmt.executeUpdate();
                int newId = 0;
                ResultSet keys = pstmt.getGeneratedKeys();
                if (keys.next()) newId = keys.getInt(1);

                Databasehelper.logActivity(email, "ADD_GOAL",
                        "Set " + goalType + " goal: PKR " + amount + " by " + deadline);

                String json = "{\"id\":" + newId
                        + ",\"goalType\":" + JsonHelper.jsonEscape(goalType)
                        + ",\"category\":" + JsonHelper.jsonEscape((category == null || category.isBlank()) ? null : category.trim())
                        + ",\"amount\":" + JsonHelper.jsonNumber(amount)
                        + ",\"deadline\":" + JsonHelper.jsonEscape(deadline)
                        + ",\"status\":\"active\"}";
                JsonHelper.sendJson(exchange, 201, json);
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }

        private void handlePut(HttpExchange exchange) throws IOException {
            String pathId = JsonHelper.extractPathId(exchange, "/api/goals");
            Map<String, String> params = JsonHelper.parseForm(exchange);
            if (pathId == null || pathId.isBlank()) pathId = params.get("id");
            String email = params.get("email");
            String status = params.get("status");

            if (pathId == null || email == null || status == null) {
                JsonHelper.sendError(exchange, 400, "id, email, and status required");
                return;
            }

            int id;
            try {
                id = Integer.parseInt(pathId);
            } catch (NumberFormatException e) {
                JsonHelper.sendError(exchange, 400, "Invalid id");
                return;
            }

            String sql = "UPDATE goals SET status = ? WHERE id = ? AND user_email = ?";
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql)) {
                pstmt.setString(1, status);
                pstmt.setInt(2, id);
                pstmt.setString(3, email);
                int rows = pstmt.executeUpdate();
                if (rows == 0) {
                    JsonHelper.sendError(exchange, 404, "Goal not found");
                    return;
                }
                Databasehelper.logActivity(email, "UPDATE_GOAL", "Marked goal #" + id + " as " + status);
                JsonHelper.sendSuccess(exchange, "Goal updated");
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }

        private void handleDelete(HttpExchange exchange) throws IOException {
            String pathId = JsonHelper.extractPathId(exchange, "/api/goals");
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
                         "DELETE FROM goals WHERE id = ? AND user_email = ?")) {
                pstmt.setInt(1, id);
                pstmt.setString(2, email);
                int rows = pstmt.executeUpdate();
                if (rows == 0) {
                    JsonHelper.sendError(exchange, 404, "Goal not found");
                    return;
                }
                Databasehelper.logActivity(email, "DELETE_GOAL", "Deleted goal #" + id);
                JsonHelper.sendSuccess(exchange, "Goal deleted");
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
            }
        }
    }
}
