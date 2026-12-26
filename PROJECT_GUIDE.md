# FinAdvisor — Beginner-Friendly Project Guide

## 1. Project Architecture (3-Tier Client-Server Architecture)

Yes — your project uses a classic **3-Tier Web Architecture**:

```
┌──────────────────────────────────┐
│  1. Frontend (Browser)           │  HTML + CSS + Vanilla JavaScript
│     webapp/index.html            │  (No frameworks, just 3 files!)
│     webapp/style.css             │
│     webapp/app.js                │
└───────────────┬──────────────────┘
                │ HTTP Requests (JSON via fetch)
                ▼
┌──────────────────────────────────┐
│  2. Backend (Server)             │  Node.js + Express
│     server.js                    │  (Serves frontend + REST API on port 7000)
│     db.js                        │
└───────────────┬──────────────────┘
                │ MongoDB Driver
                ▼
┌──────────────────────────────────┐
│  3. Database                     │  MongoDB (NoSQL)
│     users, transactions,         │  (Auto-seeded from seed-data.json)
│     budgets, goals, activity_log │
└──────────────────────────────────┘
```

---

## 2. What Each File Does

### Frontend (`webapp/` — Only 3 Files!)
- **`webapp/index.html`** — The page structure: Login box, top navigation bar, `<div id="content">` where pages are shown, and popup `<dialog>` forms.
- **`webapp/style.css`** — Basic styling: colors, cards, tables, buttons, and progress bars (~150 lines).
- **`webapp/app.js`** — All frontend logic in one plain JavaScript file:
  - `api(url, method, body)` sends `fetch()` requests to the Node.js server.
  - `loadAllData()` fetches transactions, budgets, goals (and admin data for Admin users).
  - `renderOverview()`, `renderTransactions()`, `renderBudgets()`, `renderGoals()`, `renderReports()`, `renderSettings()`, and `renderAdmin*()` build the HTML for each tab.

### Backend (Node.js + Express)
- **`server.js`** — Serves `webapp/` and handles all `/api/*` routes (`login`, `register`, `profile`, `transactions`, `budgets`, `goals`, `report`, and `admin/*`).
- **`db.js`** — Connects to MongoDB (`MONGODB_URI` / `MONGO_URL`) and imports `seed-data.json` on first run if MongoDB is empty.
- **`seed-data.json`** — Your original data (2 users, 30 transactions, 16 budgets, 9 goals, 63 activity logs).

---

## 3. How to Run
1. Double-click **`run.bat`** in `D:\Financial-Advisor-Integrated` (or run `npm install && npm start`).
2. Open **http://localhost:7000**.

**Default Accounts:**
- **Client:** `salman@gmail.com` / `mkk`
- **Admin:** `admin@gmail.com` / `mjk`
