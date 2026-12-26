# FinAdvisor — Node.js + MongoDB Full-Stack Application

A personal finance web app built with **HTML, CSS, Vanilla JavaScript** on the frontend and **Node.js (Express) + MongoDB** on the backend.

## Run Locally
Double-click `run.bat` (or run `npm install && npm start`), then open **http://localhost:7000**.

## Environment Variables
- `PORT` — server port (default `7000`, set automatically by Railway/Render)
- `MONGODB_URI` or `MONGO_URL` — MongoDB connection string (default `mongodb://localhost:27017`)
- `MONGODB_DB` — database name (default `finadvisor`)

On first startup when MongoDB is empty, `db.js` automatically imports all existing users, transactions, budgets, goals, and activity logs from `seed-data.json`.

## Default Accounts
- **Client:** `salman@gmail.com` / `mkk`
- **Admin:** `admin@gmail.com` / `mjk`
