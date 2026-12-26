package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import util.Databasehelper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Map;

public class ReportController {

    private static String escHtml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }

    public static class Handler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            Map<String, String> params = JsonHelper.parseQuery(exchange);
            String email = params.get("email");
            String monthStr = params.get("month");
            String yearStr = params.get("year");

            if (email == null || monthStr == null || yearStr == null) {
                JsonHelper.sendError(exchange, 400, "email, month, and year required");
                return;
            }

            int month, year;
            try {
                month = Integer.parseInt(monthStr);
                year = Integer.parseInt(yearStr);
                if (month < 1 || month > 12) throw new NumberFormatException();
            } catch (NumberFormatException e) {
                JsonHelper.sendError(exchange, 400, "Invalid month or year");
                return;
            }

            String html = generateHtmlReport(email, month, year);
            byte[] bytes = html.getBytes(StandardCharsets.UTF_8);
            JsonHelper.addCorsHeaders(exchange);
            exchange.getResponseHeaders().set("Content-Type", "text/html; charset=UTF-8");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.getResponseBody().close();
        }

        private String generateHtmlReport(String userEmail, int month, int year) {
            SimpleDateFormat dateFormat = new SimpleDateFormat("MMMM dd, yyyy");
            String currentDate = dateFormat.format(new Date());

            String monthStr = String.format("%02d", month);
            String datePattern = year + "-" + monthStr + "%";
            NumberFormat pkrFormat = NumberFormat.getNumberInstance(Locale.US);

            double totalIncome = 0, totalExpense = 0, budgetUtilization = 0;
            StringBuilder rows = new StringBuilder();

            try (Connection conn = Databasehelper.connect()) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT COALESCE(SUM(amount),0) FROM amount WHERE user_email = ? AND type = 'income' AND date LIKE ?")) {
                    ps.setString(1, userEmail);
                    ps.setString(2, datePattern);
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) totalIncome = rs.getDouble(1);
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT COALESCE(SUM(amount),0) FROM amount WHERE user_email = ? AND type = 'expense' AND date LIKE ?")) {
                    ps.setString(1, userEmail);
                    ps.setString(2, datePattern);
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) totalExpense = rs.getDouble(1);
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT COALESCE(SUM(amount),0) FROM budget WHERE user_email = ?")) {
                    ps.setString(1, userEmail);
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) {
                        double totalBudget = rs.getDouble(1);
                        if (totalBudget > 0) {
                            budgetUtilization = (totalExpense / totalBudget) * 100.0;
                        }
                    }
                }
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT date, amount, type, title, category FROM amount WHERE user_email = ? AND date LIKE ? ORDER BY date DESC")) {
                    ps.setString(1, userEmail);
                    ps.setString(2, datePattern);
                    ResultSet rs = ps.executeQuery();
                    int count = 0;
                    while (rs.next() && count < 100) {
                        String txnDate = rs.getString("date");
                        if (txnDate != null && txnDate.length() >= 10) txnDate = txnDate.substring(0, 10);
                        double amt = rs.getDouble("amount");
                        String type = rs.getString("type");
                        String title = rs.getString("title");
                        String category = rs.getString("category");
                        if (category == null || category.isBlank()) category = "Other";
                        if (title == null || title.isBlank()) title = category + " " + type;
                        String sign = "income".equalsIgnoreCase(type) ? "+" : "-";
                        rows.append(String.format(
                                "<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td style='text-align:right;font-weight:600'>%s Rs. %s</td></tr>",
                                escHtml(txnDate), escHtml(title), escHtml(category), escHtml(type), sign, pkrFormat.format(amt)));
                        count++;
                    }
                }
            } catch (SQLException e) {
                System.out.println("Report error: " + e.getMessage());
            }

            if (rows.length() == 0) {
                rows.append("<tr><td colspan='5' style='text-align:center;color:#7d837e'>No transactions recorded for this period.</td></tr>");
            }

            double savings = totalIncome - totalExpense;
            String[] monthNames = {"January", "February", "March", "April", "May", "June",
                    "July", "August", "September", "October", "November", "December"};
            String monthName = monthNames[month - 1];

            return String.format(
                    "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Financial Report - %s %d</title><style>" +
                    "body{font-family:'DM Sans','Segoe UI',sans-serif;margin:32px;background:#f7f8f4;color:#252f2a;}" +
                    "h1{color:#174d3c;margin-bottom:4px;} .sub{color:#7d837e;font-size:13px;margin-bottom:24px;}" +
                    ".grid{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px;}" +
                    ".card{background:#fff;border:1px solid #e8ebe5;border-radius:10px;padding:16px;}" +
                    ".label{font-size:11px;color:#7d837e;text-transform:uppercase;letter-spacing:.8px;}" +
                    ".val{font-size:20px;font-weight:700;margin-top:6px;}" +
                    ".pos{color:#205b46;}.neg{color:#b94f43;}" +
                    "table{width:100%%;border-collapse:collapse;background:#fff;border:1px solid #e8ebe5;border-radius:10px;overflow:hidden;}" +
                    "th{background:#174d3c;color:#fff;text-align:left;padding:11px 14px;font-size:12px;}" +
                    "td{padding:10px 14px;border-bottom:1px solid #eef0ea;font-size:13px;}" +
                    "@media print{body{background:#fff;margin:0;}}" +
                    "</style></head><body>" +
                    "<h1>FinAdvisor Monthly Report — %s %d</h1>" +
                    "<div class='sub'>Account: %s &middot; Generated on %s</div>" +
                    "<div class='grid'>" +
                    "<div class='card'><div class='label'>Total Income</div><div class='val pos'>Rs. %s</div></div>" +
                    "<div class='card'><div class='label'>Total Expenses</div><div class='val neg'>Rs. %s</div></div>" +
                    "<div class='card'><div class='label'>Net Savings</div><div class='val %s'>Rs. %s</div></div>" +
                    "<div class='card'><div class='label'>Budget Used</div><div class='val'>%.0f%%</div></div>" +
                    "</div><table><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Type</th><th style='text-align:right'>Amount</th></tr></thead><tbody>%s</tbody></table></body></html>",
                    monthName, year, monthName, year, escHtml(userEmail), escHtml(currentDate),
                    pkrFormat.format(totalIncome), pkrFormat.format(totalExpense),
                    savings >= 0 ? "pos" : "neg", pkrFormat.format(savings),
                    budgetUtilization, rows.toString());
        }
    }
}
