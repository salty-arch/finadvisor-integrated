package util;

import java.sql.*;
import java.util.HashSet;
import java.util.Set;

public class Databasehelper {
    private static final String URL = "jdbc:sqlite:database.db";

    public static Connection connect() {
        try {
            Connection conn = DriverManager.getConnection(URL);
            try (Statement s = conn.createStatement()) {
                s.execute("PRAGMA busy_timeout = 5000;");
                s.execute("PRAGMA journal_mode = WAL;");
            }
            return conn;
        } catch (SQLException e) {
            System.out.println("Connection failed: " + e.getMessage());
            return null;
        }
    }

    public static void create_table() {
        String usersTable = "CREATE TABLE IF NOT EXISTS users (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                "email TEXT UNIQUE NOT NULL, " +
                "password TEXT NOT NULL, " +
                "role TEXT NOT NULL CHECK(role IN ('Client','Admin')), " +
                "name TEXT" +
                ");";

        String amountTable = "CREATE TABLE IF NOT EXISTS amount (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                "user_email TEXT, " +
                "type TEXT CHECK (type IN ('income','expense')), " +
                "amount REAL, " +
                "date TEXT DEFAULT CURRENT_TIMESTAMP, " +
                "title TEXT, " +
                "category TEXT, " +
                "FOREIGN KEY (user_email) REFERENCES users(email)" +
                ");";

        String budgetTable = "CREATE TABLE IF NOT EXISTS budget (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                "user_email TEXT, " +
                "budget_category TEXT, " +
                "amount REAL, " +
                "remaining_budget REAL, " +
                "FOREIGN KEY (user_email) REFERENCES users(email)" +
                ");";

        String goalsTable = "CREATE TABLE IF NOT EXISTS goals (" +
                "id INTEGER PRIMARY KEY AUTOINCREMENT, " +
                "user_email TEXT NOT NULL, " +
                "goal_type TEXT NOT NULL CHECK (goal_type IN ('saving', 'limit spending')), " +
                "category TEXT, " +
                "amount REAL NOT NULL, " +
                "deadline TEXT NOT NULL, " +
                "status TEXT DEFAULT 'active'" +
                ");";

        try (Connection conn = connect()) {
            if (conn == null) return;
            try (Statement stmt = conn.createStatement()) {
                stmt.execute(usersTable);
                stmt.execute(amountTable);
                stmt.execute(budgetTable);
                stmt.execute(goalsTable);
            }
            migrateSchema(conn);
            seedDefaultUsers(conn);
            System.out.println("Database tables ready.");
        } catch (SQLException e) {
            System.out.println("Creating tables failed: " + e.getMessage());
        }
    }

    private static void migrateSchema(Connection conn) throws SQLException {
        Set<String> userCols = getColumns(conn, "users");
        if (!userCols.contains("name")) {
            try (Statement s = conn.createStatement()) {
                s.execute("ALTER TABLE users ADD COLUMN name TEXT");
            }
        }

        Set<String> amountCols = getColumns(conn, "amount");
        if (!amountCols.contains("title")) {
            try (Statement s = conn.createStatement()) {
                s.execute("ALTER TABLE amount ADD COLUMN title TEXT");
            }
        }
        if (!amountCols.contains("category")) {
            try (Statement s = conn.createStatement()) {
                s.execute("ALTER TABLE amount ADD COLUMN category TEXT");
            }
        }

        Set<String> budgetCols = getColumns(conn, "budget");
        if (!budgetCols.contains("remaining_budget")) {
            try (Statement s = conn.createStatement()) {
                s.execute("ALTER TABLE budget ADD COLUMN remaining_budget REAL");
                s.execute("UPDATE budget SET remaining_budget = amount WHERE remaining_budget IS NULL");
            }
        }
    }

    private static Set<String> getColumns(Connection conn, String table) throws SQLException {
        Set<String> cols = new HashSet<>();
        try (Statement s = conn.createStatement();
             ResultSet rs = s.executeQuery("PRAGMA table_info(" + table + ")")) {
            while (rs.next()) {
                cols.add(rs.getString("name").toLowerCase());
            }
        }
        return cols;
    }

    private static void seedDefaultUsers(Connection conn) {
        try (Statement s = conn.createStatement();
             ResultSet rs = s.executeQuery("SELECT COUNT(*) FROM users")) {
            if (rs.next() && rs.getInt(1) == 0) {
                try (PreparedStatement ps = conn.prepareStatement(
                        "INSERT OR IGNORE INTO users (email, password, role, name) VALUES (?, ?, ?, ?)")) {
                    ps.setString(1, "admin@gmail.com");
                    ps.setString(2, "mjk");
                    ps.setString(3, "Admin");
                    ps.setString(4, "System Admin");
                    ps.executeUpdate();

                    ps.setString(1, "salman@gmail.com");
                    ps.setString(2, "mkk");
                    ps.setString(3, "Client");
                    ps.setString(4, "Salman");
                    ps.executeUpdate();
                }
            }
        } catch (SQLException e) {
            System.out.println("Seeding users skipped: " + e.getMessage());
        }
    }

    public static void create_activity_log_table() {
        String sql = """
            CREATE TABLE IF NOT EXISTS activity_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_email TEXT NOT NULL,
                activity_type TEXT NOT NULL,
                activity_details TEXT,
                timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
            );
        """;

        try (Connection conn = connect()) {
            if (conn == null) return;
            try (Statement stmt = conn.createStatement()) {
                stmt.execute(sql);
            }
        } catch (SQLException e) {
            System.out.println("Failed to create activity log table: " + e.getMessage());
        }
    }

    public static void logActivity(String userEmail, String activityType, String details) {
        String sql = "INSERT INTO activity_log(user_email, activity_type, activity_details) VALUES (?, ?, ?)";
        try (Connection conn = connect()) {
            if (conn == null) return;
            try (PreparedStatement pstmt = conn.prepareStatement(sql)) {
                pstmt.setString(1, userEmail);
                pstmt.setString(2, activityType);
                pstmt.setString(3, details);
                pstmt.executeUpdate();
            }
        } catch (SQLException e) {
            System.out.println("Failed to log activity: " + e.getMessage());
        }
    }
}
