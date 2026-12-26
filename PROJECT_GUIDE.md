# FinAdvisor — Beginner-Friendly Project Guide

This guide explains how the **FinAdvisor** project works in plain English, even if you have never written frontend code (HTML, CSS, or JavaScript) before.

---

## 1. The Big Picture (How Everything Connects)

Your app has **three parts** working together:

```
[ Web Browser (Frontend) ]  <--- JSON over HTTP --->  [ Java Server (Backend) ]  <--- SQL --->  [ SQLite (database.db) ]
  HTML + CSS + JavaScript                               Port 7000                                 Saves all data
```

1. **Frontend (`webapp/` folder):** What the user sees and clicks in the browser (buttons, forms, charts, tables).
2. **Backend (`src/` folder):** Your Java program (`ApiServer.java`) running on `http://localhost:7000`. It receives requests from the browser, runs SQL queries, and sends back JSON data.
3. **Database (`database.db`):** A single SQLite file that permanently stores users, transactions, budgets, goals, and activity logs.

**Why only one server?**
Your Java server does **two jobs**:
- When the browser asks for `/` or `/css/style.css` or `/js/app.js`, `StaticFileHandler.java` sends the frontend files.
- When the browser asks for `/api/transactions` or `/api/login`, the Java API controllers talk to SQLite and return JSON.

---

## 2. Frontend Files Explained (No Prior Experience Needed)

A website is always made of three basic languages:
- **HTML** = the skeleton (headings, buttons, inputs, tables).
- **CSS** = the styling (colors, fonts, spacing, layout).
- **JavaScript (JS)** = the brain (what happens when you click a button, fetch data from Java, or switch tabs).

Your entire frontend is in **`webapp/`** and only has **6 main files**:

| File | Role | Plain-English Explanation |
|---|---|---|
| `webapp/index.html` | **Structure** | Contains the Login screen, the Sidebar menu, the Main page area (`<div id="pageContent">`), and popup forms (`<dialog>` modals) for adding transactions, budgets, and goals. |
| `webapp/css/style.css` | **Design** | Controls the emerald-green & warm-paper colors, card borders, responsive mobile sidebar, and table styling. |
| `webapp/js/api.js` | **Messenger** | Talks to the Java backend using `fetch()`. Has one simple function per API endpoint (like `api.login()`, `api.getTransactions()`, `api.addGoal()`). Also remembers who is logged in using browser `localStorage`. |
| `webapp/js/model.js` | **Math & Helpers** | Pure helper functions: formats currency (`Rs. 12,500`), sums up income/expenses (`summarize()`), filters transactions by search/category, and converts transactions to a CSV file. |
| `webapp/js/icons.js` | **Icons** | Stores small SVG drawings (wallet, trash can, chart, etc.) so no external icon library is needed. |
| `webapp/js/app.js` | **Main Controller** | Ties everything together: loads data from `api.js`, draws the current page (`overviewPage()`, `transactionsPage()`, `budgetsPage()`, `goalsPage()`, `reportsPage()`, `settingsPage()`, and Admin pages), and listens for button clicks and form submits. |

---

## 3. Step-by-Step: What Happens When You Click "Add Transaction"?

If your teacher asks *"Walk me through how data goes from the UI to the database"*, here is the exact 5-step flow:

1. **User clicks "Add transaction"** → `app.js` opens the popup form (`#transactionDialog`).
2. **User fills Description, Amount, Date, Category and clicks "Save"** → `app.js` reads the values from the form inputs.
3. **Frontend calls Java** → `app.js` calls `api.addTransaction(email, item)` in `api.js`.
4. **Java saves to SQLite** → `api.js` sends a `POST /api/transactions` HTTP request with JSON data. `TransactionController.java` receives it, inserts a new row into the `amount` table in `database.db`, and logs the action in `activity_log`.
5. **Screen updates** → `app.js` calls `loadData()` to fetch the fresh list from SQLite and `render()` to redraw the page with the new transaction and updated totals.

---

## 4. Key Frontend Concepts Used (Easy Definitions)

- **Single Page App (SPA):** Instead of reloading the whole browser page every time you click a sidebar link, the URL hash changes (`#overview`, `#transactions`, `#budgets`, `#goals`). JavaScript sees `hashchange` and swaps the HTML inside `<div id="pageContent">`.
- **`state` object (in `app.js`):** One JavaScript object that holds everything currently on screen (logged-in `user`, selected `month`, `transactions`, `budgets`, `goals`, and `admin` data).
- **`fetch()` + `async/await` (in `api.js`):** Built-in browser function that sends HTTP requests (`GET`, `POST`, `PUT`, `DELETE`) to your Java server and waits for the JSON response without freezing the page.
- **`localStorage` (in `api.js`):** Small browser storage used only to remember which user is logged in (`finadvisor.session.v1`) so refreshing the page doesn't log you out. All real financial data lives in SQLite.
- **`<dialog>` modals (in `index.html`):** Built-in HTML popup boxes opened with `.showModal()` and closed with `.close()`.

---

## 5. Backend Files & Database Tables

### Java Controllers (`src/api/`)
- **`ApiServer.java`** — Starts the built-in JDK `HttpServer` on port `7000` (or the `PORT` environment variable) and maps every `/api/*` URL to its controller.
- **`AuthController.java`** — Handles `/api/login`, `/api/register`, and `/api/profile` (update name or password).
- **`TransactionController.java`** — Handles `GET`, `POST`, `PUT`, `DELETE` on `/api/transactions`.
- **`BudgetController.java`** — Handles `GET` and `PUT` (create or update) on `/api/budgets`.
- **`GoalController.java`** — Handles `GET`, `POST`, `PUT` (mark completed/active), and `DELETE` on `/api/goals`.
- **`ReportController.java`** — Generates a printable HTML monthly financial report at `/api/report`.
- **`AdminController.java`** — Handles `/api/admin/users`, `/api/admin/delete-user`, `/api/admin/activity`, `/api/admin/financial-report`, and `/api/admin/change-password`.
- **`JsonHelper.java`** — Sends JSON responses and parses incoming JSON/form data.
- **`StaticFileHandler.java`** — Serves `webapp/index.html`, CSS, and JS files.

### SQLite Tables (`database.db`, managed by `src/util/Databasehelper.java`)
1. **`users`** — `id, email, password, role ('Client' or 'Admin'), name`
2. **`amount`** — `id, user_email, type ('income' or 'expense'), amount, date, title, category`
3. **`budget`** — `id, user_email, budget_category, amount, remaining_budget`
4. **`goals`** — `id, user_email, goal_type ('saving' or 'limit spending'), category, amount, deadline, status`
5. **`activity_log`** — `id, user_email, activity_type, activity_details, timestamp`

---

## 6. How to Run the Project

1. Open the folder `D:\Financial-Advisor-Integrated`.
2. Double-click **`run.bat`** (or run `run.bat` in Command Prompt).
3. Open **http://localhost:7000** in your browser.

**Default Test Accounts:**
- **Client:** `salman@gmail.com` / `mkk`
- **Admin:** `admin@gmail.com` / `mjk`

---

## 7. Quick Viva / Presentation Q&A

**Q: What frameworks did you use for the frontend?**
> None — it's pure HTML, CSS, and vanilla JavaScript (ES Modules). That keeps the project lightweight with zero npm build steps, and makes it easy to serve directly from our Java HTTP server.

**Q: How do the frontend and Java backend communicate?**
> Through a REST-style JSON API over HTTP. The frontend uses `fetch()` in `api.js` to send `GET`, `POST`, `PUT`, and `DELETE` requests to `/api/*`, and the Java controllers respond with JSON data from SQLite.

**Q: How does role-based access (Client vs Admin) work?**
> When a user logs in via `/api/login`, Java checks the `users` table and returns `{ email, role, name }`. If `role === 'Admin'`, `app.js` reveals the Administration section in the sidebar (Admin Overview, Users, Activity Log, System Report).

**Q: Where is the data stored?**
> Everything is stored in `database.db` (SQLite) using JDBC (`sqlite-jdbc`) in `Databasehelper.java`.
