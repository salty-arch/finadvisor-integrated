package api;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;

public class StaticFileHandler implements HttpHandler {

    private static final String WEB_ROOT = "webapp";
    private static final Map<String, String> MIME = Map.of(
            "html", "text/html; charset=UTF-8",
            "css", "text/css; charset=UTF-8",
            "js", "text/javascript; charset=UTF-8",
            "json", "application/json; charset=UTF-8",
            "md", "text/markdown; charset=UTF-8",
            "png", "image/png",
            "jpg", "image/jpeg",
            "svg", "image/svg+xml; charset=UTF-8",
            "ico", "image/x-icon"
    );

    @Override
    public void handle(HttpExchange exchange) throws IOException {
        String path = exchange.getRequestURI().getPath();
        if (path == null || path.equals("/")) path = "/index.html";

        Path root = Paths.get(WEB_ROOT).toAbsolutePath().normalize();
        Path file = root.resolve(path.startsWith("/") ? path.substring(1) : path).normalize();

        if (!file.startsWith(root) || !Files.exists(file) || Files.isDirectory(file)) {
            String resp = "404 Not Found";
            exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=UTF-8");
            exchange.sendResponseHeaders(404, resp.length());
            exchange.getResponseBody().write(resp.getBytes());
            exchange.getResponseBody().close();
            return;
        }

        String ext = path.contains(".") ? path.substring(path.lastIndexOf('.') + 1).toLowerCase() : "";
        String mime = MIME.getOrDefault(ext, "application/octet-stream");

        exchange.getResponseHeaders().set("Content-Type", mime);
        exchange.getResponseHeaders().set("Cache-Control", "no-cache");
        exchange.sendResponseHeaders(200, Files.size(file));
        Files.copy(file, exchange.getResponseBody());
        exchange.getResponseBody().close();
    }
}
