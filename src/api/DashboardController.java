package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import util.Databasehelper;

import java.io.IOException;
import java.sql.*;
import java.util.Map;

public class DashboardController {

    public static class SummaryHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            Map<String, String> params = JsonHelper.parseQuery(exchange);
            String email = params.get("email");
            if (email == null || email.isBlank()) {
                JsonHelper.sendError(exchange, 400, "email parameter required");
                return;
            }

            double totalIncome = 0, totalExpense = 0, totalBudget = 0, totalRemaining = 0;
            int txCount = 0, budgetCount = 0;

            try (Connection conn = Databasehelper.connect()) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount ELSE 0 END),0), " +
                        "COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0), COUNT(*) " +
                        "FROM amount WHERE user_email = ?")) {
                    ps.setString(1, email);
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) {
                        totalIncome = rs.getDouble(1);
                        totalExpense = rs.getDouble(2);
                        txCount = rs.getInt(3);
                    }
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT COALESCE(SUM(amount),0), COALESCE(SUM(remaining_budget),0), COUNT(*) " +
                        "FROM budget WHERE user_email = ?")) {
                    ps.setString(1, email);
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) {
                        totalBudget = rs.getDouble(1);
                        totalRemaining = rs.getDouble(2);
                        budgetCount = rs.getInt(3);
                    }
                }
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Error: " + e.getMessage());
                return;
            }

            double savings = totalIncome - totalExpense;
            double totalSpent = Math.max(0, totalBudget - totalRemaining);

            String json = "{\"totalIncome\":" + JsonHelper.jsonNumber(totalIncome)
                    + ",\"totalExpense\":" + JsonHelper.jsonNumber(totalExpense)
                    + ",\"savings\":" + JsonHelper.jsonNumber(savings)
                    + ",\"totalBudget\":" + JsonHelper.jsonNumber(totalBudget)
                    + ",\"totalRemaining\":" + JsonHelper.jsonNumber(totalRemaining)
                    + ",\"totalSpent\":" + JsonHelper.jsonNumber(totalSpent)
                    + ",\"transactionCount\":" + txCount
                    + ",\"budgetCount\":" + budgetCount + "}";

            JsonHelper.sendJson(exchange, 200, json);
        }
    }
}
