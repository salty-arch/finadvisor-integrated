package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import util.Databasehelper;

import java.io.IOException;
import java.sql.*;
import java.util.Map;

public class AuthController {

    private static String defaultName(String email, String name) {
        if (name != null && !name.isBlank()) return name.trim();
        if (email != null && email.contains("@")) {
            String local = email.substring(0, email.indexOf('@'));
            if (!local.isEmpty()) {
                return Character.toUpperCase(local.charAt(0)) + local.substring(1);
            }
        }
        return "User";
    }

    public static class LoginHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                JsonHelper.sendError(exchange, 405, "Method not allowed");
                return;
            }
            Map<String, String> params = JsonHelper.parseForm(exchange);
            String email = params.get("email");
            String password = params.get("password");

            if (email == null || email.isBlank() || password == null || password.isEmpty()) {
                JsonHelper.sendError(exchange, 400, "Email and password required");
                return;
            }

            String sql = "SELECT role, name FROM users WHERE email = ? AND password = ?";
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql)) {
                pstmt.setString(1, email.trim());
                pstmt.setString(2, password);
                ResultSet rs = pstmt.executeQuery();

                if (rs.next()) {
                    String role = rs.getString("role");
                    String name = defaultName(email.trim(), rs.getString("name"));
                    Databasehelper.logActivity(email.trim(), "LOGIN", "User logged in via web");
                    String json = "{\"email\":" + JsonHelper.jsonEscape(email.trim())
                            + ",\"role\":" + JsonHelper.jsonEscape(role)
                            + ",\"name\":" + JsonHelper.jsonEscape(name) + "}";
                    JsonHelper.sendJson(exchange, 200, json);
                } else {
                    JsonHelper.sendError(exchange, 401, "Invalid email or password");
                }
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Login failed: " + e.getMessage());
            }
        }
    }

    public static class RegisterHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
                JsonHelper.sendError(exchange, 405, "Method not allowed");
                return;
            }
            Map<String, String> params = JsonHelper.parseForm(exchange);
            String email = params.get("email");
            String password = params.get("password");
            String name = params.get("name");

            if (email == null || email.isBlank() || password == null || password.length() < 3) {
                JsonHelper.sendError(exchange, 400, "Valid email and password (min 3 chars) required");
                return;
            }

            String trimmedEmail = email.trim();
            String displayName = defaultName(trimmedEmail, name);

            String sql = "INSERT INTO users (email, password, role, name) VALUES (?, ?, 'Client', ?)";
            try (Connection conn = Databasehelper.connect();
                 PreparedStatement pstmt = conn.prepareStatement(sql)) {
                pstmt.setString(1, trimmedEmail);
                pstmt.setString(2, password);
                pstmt.setString(3, displayName);
                pstmt.executeUpdate();
                Databasehelper.logActivity(trimmedEmail, "REGISTER", "User registered via web");
                String json = "{\"email\":" + JsonHelper.jsonEscape(trimmedEmail)
                        + ",\"role\":\"Client\""
                        + ",\"name\":" + JsonHelper.jsonEscape(displayName) + "}";
                JsonHelper.sendJson(exchange, 201, json);
            } catch (SQLException e) {
                if (e.getMessage() != null && e.getMessage().contains("UNIQUE")) {
                    JsonHelper.sendError(exchange, 409, "Email already registered");
                } else {
                    JsonHelper.sendError(exchange, 500, "Registration failed: " + e.getMessage());
                }
            }
        }
    }

    public static class ProfileHandler implements HttpHandler {
        @Override
        public void handle(HttpExchange exchange) throws IOException {
            if (JsonHelper.handleOptions(exchange)) return;
            String method = exchange.getRequestMethod().toUpperCase();
            if (!method.equals("PUT") && !method.equals("POST")) {
                JsonHelper.sendError(exchange, 405, "Method not allowed");
                return;
            }

            Map<String, String> params = JsonHelper.parseForm(exchange);
            String email = params.get("email");
            String name = params.get("name");
            String currentPassword = params.get("currentPassword");
            String newPassword = params.get("newPassword");

            if (email == null || email.isBlank()) {
                JsonHelper.sendError(exchange, 400, "Email is required");
                return;
            }

            try (Connection conn = Databasehelper.connect()) {
                if (newPassword != null && !newPassword.isEmpty()) {
                    if (newPassword.length() < 3) {
                        JsonHelper.sendError(exchange, 400, "New password must be at least 3 characters");
                        return;
                    }
                    if (currentPassword != null && !currentPassword.isEmpty()) {
                        try (PreparedStatement check = conn.prepareStatement(
                                "SELECT password FROM users WHERE email = ?")) {
                            check.setString(1, email);
                            ResultSet rs = check.executeQuery();
                            if (!rs.next()) {
                                JsonHelper.sendError(exchange, 404, "User not found");
                                return;
                            }
                            if (!rs.getString("password").equals(currentPassword)) {
                                JsonHelper.sendError(exchange, 403, "Current password is incorrect");
                                return;
                            }
                        }
                    }
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE users SET password = ? WHERE email = ?")) {
                        ps.setString(1, newPassword);
                        ps.setString(2, email);
                        ps.executeUpdate();
                    }
                    Databasehelper.logActivity(email, "CHANGE_PASSWORD", "User changed password");
                }

                if (name != null && !name.isBlank()) {
                    try (PreparedStatement ps = conn.prepareStatement(
                            "UPDATE users SET name = ? WHERE email = ?")) {
                        ps.setString(1, name.trim());
                        ps.setString(2, email);
                        ps.executeUpdate();
                    }
                    Databasehelper.logActivity(email, "UPDATE_PROFILE", "Updated profile name to " + name.trim());
                }

                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT email, role, name FROM users WHERE email = ?")) {
                    ps.setString(1, email);
                    ResultSet rs = ps.executeQuery();
                    if (rs.next()) {
                        String role = rs.getString("role");
                        String finalName = defaultName(email, rs.getString("name"));
                        String json = "{\"email\":" + JsonHelper.jsonEscape(email)
                                + ",\"role\":" + JsonHelper.jsonEscape(role)
                                + ",\"name\":" + JsonHelper.jsonEscape(finalName) + "}";
                        JsonHelper.sendJson(exchange, 200, json);
                    } else {
                        JsonHelper.sendError(exchange, 404, "User not found");
                    }
                }
            } catch (SQLException e) {
                JsonHelper.sendError(exchange, 500, "Profile update failed: " + e.getMessage());
            }
        }
    }
}
