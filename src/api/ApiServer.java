package api;

import com.sun.net.httpserver.HttpServer;
import util.Databasehelper;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.concurrent.Executors;

public class ApiServer {

    public static void main(String[] args) throws IOException {
        Databasehelper.create_table();
        Databasehelper.create_activity_log_table();

        int port = 7000;
        String envPort = System.getenv("PORT");
        if (envPort != null && !envPort.isBlank()) {
            try { port = Integer.parseInt(envPort.trim()); } catch (NumberFormatException ignored) {}
        }

        HttpServer server = HttpServer.create(new InetSocketAddress(port), 0);

        server.createContext("/api/login", new AuthController.LoginHandler());
        server.createContext("/api/register", new AuthController.RegisterHandler());
        server.createContext("/api/profile", new AuthController.ProfileHandler());
        server.createContext("/api/summary", new DashboardController.SummaryHandler());
        server.createContext("/api/transactions", new TransactionController.Handler());
        server.createContext("/api/budgets", new BudgetController.Handler());
        server.createContext("/api/goals", new GoalController.Handler());
        server.createContext("/api/report", new ReportController.Handler());

        server.createContext("/api/admin/users", new AdminController.UsersHandler());
        server.createContext("/api/admin/delete-user", new AdminController.DeleteUserHandler());
        server.createContext("/api/admin/activity", new AdminController.ActivityHandler());
        server.createContext("/api/admin/financial-report", new AdminController.FinancialReportHandler());
        server.createContext("/api/admin/change-password", new AdminController.ChangePasswordHandler());

        server.createContext("/", new StaticFileHandler());

        server.setExecutor(Executors.newFixedThreadPool(8));
        server.start();
        System.out.println("FinAdvisor Java Server running at http://localhost:" + port);
    }
}
