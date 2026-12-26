# FinAdvisor — Integrated Java + SQLite Full-Stack Application

This project integrates the **FinAdvisor** frontend (`webapp/`) with the **Java 21 + SQLite** backend (`src/`, `database.db`) in a single self-contained project folder.

## Features Implemented (All SQLite-Backed)
- **Authentication**: Sign in and create account (`/api/login`, `/api/register`) with Client and Admin roles.
- **Monthly Overview**: Real-time balance, income, expense, savings rate, 6/12-month cash-flow chart, spending donut chart, recent transactions, and budget summary.
- **Transactions**: Full CRUD (Add, Edit, Delete via `GET/POST/PUT/DELETE /api/transactions`), search, type & category filters, pagination, and CSV export.
- **Budgets**: Monthly category limits (`Food`, `Transport`, `Bills`, `Shopping`, `Other`) with upsert persistence (`GET/PUT /api/budgets`).
- **Financial Goals**: Create saving targets or spending limits with deadlines, filter by status (`All`, `Active`, `Completed`, `Missed`), mark completed/reopen, and delete (`GET/POST/PUT/DELETE /api/goals`).
- **Reports**: Six-month analytics, spending highlights, CSV export, and printable server-generated HTML Monthly Financial Report (`/api/report`).
- **Settings**: Update display name, change password (`/api/profile`), and download JSON backup.
- **Admin Panel** (visible when signed in as an Admin):
  - System overview KPIs
  - Client account management & password-verified client deletion (`/api/admin/users`, `/api/admin/delete-user`)
  - Searchable SQLite audit trail (`/api/admin/activity`)
  - Per-user & system-wide budget financial report (`/api/admin/financial-report`)

## How to Run
From `D:\Financial-Advisor-Integrated`, run:

```powershell
.\run.ps1
```

Then open **http://localhost:7000** in your browser.

## Default Accounts
- **Client:** `salman@gmail.com` / `mkk`
- **Admin:** `admin@gmail.com` / `mjk`
