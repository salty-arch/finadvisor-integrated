package api;

import com.sun.net.httpserver.HttpExchange;

import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

public class JsonHelper {

    public static void addCorsHeaders(HttpExchange exchange) {
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
        exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type, Accept");
    }

    public static boolean handleOptions(HttpExchange exchange) throws IOException {
        if ("OPTIONS".equalsIgnoreCase(exchange.getRequestMethod())) {
            addCorsHeaders(exchange);
            exchange.sendResponseHeaders(204, -1);
            exchange.getResponseBody().close();
            return true;
        }
        return false;
    }

    public static void sendJson(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        addCorsHeaders(exchange);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.getResponseBody().close();
    }

    public static void sendError(HttpExchange exchange, int status, String message) throws IOException {
        sendJson(exchange, status, "{\"error\":" + jsonEscape(message) + "}");
    }

    public static void sendSuccess(HttpExchange exchange, String message) throws IOException {
        sendJson(exchange, 200, "{\"message\":" + jsonEscape(message) + "}");
    }

    public static Map<String, String> parseForm(HttpExchange exchange) throws IOException {
        Map<String, String> params = new LinkedHashMap<>();
        String ct = exchange.getRequestHeaders().getFirst("Content-Type");
        String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8).trim();
        if (body.isEmpty()) return params;

        if (ct != null && ct.toLowerCase(Locale.ROOT).startsWith("application/x-www-form-urlencoded")) {
            String[] pairs = body.split("&");
            for (String pair : pairs) {
                String[] kv = pair.split("=", 2);
                if (kv.length == 2) {
                    params.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
                            URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
                }
            }
        } else if (body.startsWith("{") && body.endsWith("}")) {
            String inner = body.substring(1, body.length() - 1);
            int depth = 0;
            StringBuilder key = new StringBuilder();
            StringBuilder val = new StringBuilder();
            boolean inKey = true;
            boolean inStr = false;
            boolean escaped = false;

            for (int i = 0; i < inner.length(); i++) {
                char c = inner.charAt(i);
                if (escaped) {
                    if (inKey) key.append(c);
                    else val.append(c);
                    escaped = false;
                    continue;
                }
                if (c == '\\' && inStr) {
                    escaped = true;
                    continue;
                }
                if (c == '"') {
                    inStr = !inStr;
                    continue;
                }
                if (!inStr && (c == '{' || c == '[')) {
                    depth++;
                } else if (!inStr && (c == '}' || c == ']')) {
                    depth--;
                } else if (!inStr && c == ':' && depth == 0 && inKey) {
                    inKey = false;
                    continue;
                } else if (!inStr && c == ',' && depth == 0) {
                    putJsonEntry(params, key.toString(), val.toString());
                    key.setLength(0);
                    val.setLength(0);
                    inKey = true;
                    continue;
                }
                if (inKey) key.append(c);
                else val.append(c);
            }
            if (key.length() > 0) {
                putJsonEntry(params, key.toString(), val.toString());
            }
        }
        return params;
    }

    private static void putJsonEntry(Map<String, String> params, String rawKey, String rawVal) {
        String k = rawKey.trim();
        String v = rawVal.trim();
        if (!k.isEmpty()) {
            if ("null".equals(v)) {
                params.put(k, null);
            } else {
                params.put(k, v);
            }
        }
    }

    public static Map<String, String> parseQuery(HttpExchange exchange) {
        Map<String, String> params = new LinkedHashMap<>();
        String query = exchange.getRequestURI().getRawQuery();
        if (query != null && !query.isEmpty()) {
            String[] pairs = query.split("&");
            for (String pair : pairs) {
                String[] kv = pair.split("=", 2);
                if (kv.length == 2) {
                    params.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
                            URLDecoder.decode(kv[1], StandardCharsets.UTF_8));
                }
            }
        }
        return params;
    }

    public static String extractPathId(HttpExchange exchange, String basePrefix) {
        String path = exchange.getRequestURI().getPath();
        if (path.length() > basePrefix.length() && path.startsWith(basePrefix + "/")) {
            return URLDecoder.decode(path.substring(basePrefix.length() + 1), StandardCharsets.UTF_8);
        }
        return null;
    }

    public static String jsonEscape(String s) {
        if (s == null) return "null";
        return "\"" + s.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t") + "\"";
    }

    public static String jsonNumber(double n) {
        if (n == Math.floor(n) && !Double.isInfinite(n)) {
            return String.valueOf((long) n);
        }
        return String.format(Locale.US, "%.2f", n);
    }
}
