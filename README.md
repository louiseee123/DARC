# CDRRMO DARC Monitoring System

A web-based system for the **City Disaster Risk Reduction and Management Office (CDRRMO), Toledo City, Cebu** to monitor, track, and evaluate the daily submission of **Daily Activity Reports (DARC)** from personnel across all office sections.

The City DRRM Officer gets one centralized dashboard showing who submitted, who did not, and who is exempt — with full audit accountability.

---

## Quick Start (5 minutes)

### Step 1 — Create the database in Supabase

1. Open your Supabase project → **SQL Editor** → **New query**.
2. Open [`supabase/schema.sql`](supabase/schema.sql), copy its **entire** contents, paste it into the SQL Editor, and click **Run**.
3. Wait for the **Success** message. This creates:
   - All tables (`profiles`, `sections`, `evaluator_assignments`, `personnel`, `darc_records`, `audit_logs`, `system_settings`)
   - Row Level Security policies (role-based, server-enforced)
   - The 5 CDRRMO sections
   - User accounts (Super Admin + 4 evaluators) with section assignments
   - Sample personnel and sample DARC records for the last 3 days (development data)
   - Default system settings

### Step 2 — Turn OFF email confirmation

Go to **Supabase Dashboard → Authentication → Providers → Email** and turn **OFF** "Confirm email".
This allows evaluator accounts created inside the app to sign in immediately.

### Step 3 — Open the app and sign in

Run the app (`npm install && npm run dev`) and sign in with the seeded Super Admin account:

| Role | Email | Password |
|---|---|---|
| **City DRRM Officer (Super Admin)** | `admin@cdrrmo.toledo.local` | `Admin@123` |
| Research & Planning Evaluator | `research@cdrrmo.toledo.local` | `Eval@123` |
| Operations Evaluator | `operations@cdrrmo.toledo.local` | `Eval@123` |
| Monitoring & Evaluation Evaluator | `me@cdrrmo.toledo.local` | `Eval@123` |
| EOC & Administration Evaluator | `eocadmin@cdrrmo.toledo.local` | `Eval@123` |

> ⚠️ **Change these passwords immediately** after first login. The seeded accounts are for initial setup only.

---

## Before Production Use

1. **Replace the sample personnel** with the actual CDRRMO roster:
   - Go to **Personnel Management** → deactivate or edit the sample names, then add the real personnel.
   - Sample DARC records were generated for the last 3 days so dashboards/charts are demonstrable. As Super Admin you can delete individual records from the Daily Checklist (trash icon) — deletions are written to the audit log.
2. **Change all seeded passwords.**
3. **Review evaluator assignments** under **Evaluator Management** and adjust to the office's actual structure.

---

## Features

### Roles & Access Control
- **City DRRM Officer (Super Admin)** — full access: dashboard, all sections, personnel & evaluator management, historical records, reports, audit logs, settings, record corrections.
- **Section Evaluators** — restricted to assigned sections only. The EOC & Administration evaluator covers both sections with one account. Evaluators cannot see other sections or change global settings.
- Access is enforced **server-side** with PostgreSQL Row Level Security — not just hidden buttons.

### Daily DARC Checklist (core module)
- Date + section selectors; live counts (total, submitted, not submitted, exempt, compliance %).
- One-click status marking: **Submitted / Not Submitted / Exempt** (exempt requires a reason: Official Leave, Sick Leave, Official Business, Rest Day, Other).
- Remarks per record; automatic date/time + evaluator stamping; previous status preserved in the audit log.
- Duplicate records for the same person + date are prevented by a database unique constraint.
- Search by name and filter by status. Past dates stay intact and editable.

### Dashboards
- Summary cards, overall compliance progress bar, per-section compliance cards (with assigned evaluator), and a submitted-vs-not-submitted bar chart.
- Compliance formula: **Submitted ÷ (Total − Exempt) × 100** — exempt personnel are never counted as submitted or unsubmitted.

### Historical Records & Analytics
- Daily, weekly, and monthly compliance summaries over any date range.
- Individual personnel submission history.
- Repeated missed submissions report.

### Reports & Export
- Daily Overall, Daily Section, Monthly Summary, and Personnel History reports.
- Export to **Excel (.xlsx)**, **PDF (.pdf)**, and **CSV (.csv)** with the CDRRMO header, period, section, totals, compliance %, evaluator, and date generated. Every export is written to the audit log.

### Audit Logs
- Login/logout, status changes (with previous → new value), personnel and evaluator changes, admin corrections, report generation, and settings changes. Append-only — evaluators cannot modify or erase history.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite |
| Database & Auth | Supabase (PostgreSQL + GoTrue) |
| Security | Row Level Security, bcrypt password hashing (Supabase Auth) |
| Charts | Recharts |
| Exports | SheetJS (Excel), jsPDF (PDF), native CSV |

The Supabase connection (project URL + publishable key) lives in `.env`. The publishable key is safe to ship in the browser — all data access is protected by RLS policies.

## Project Structure

```
cdrrmo-darc-system/
├── supabase/
│   └── schema.sql          # Run once in Supabase SQL Editor
├── public/assets/          # CDRRMO logo + City of Toledo seal
├── src/
│   ├── lib/                # Supabase client, API layer, utilities
│   ├── context/            # Auth state (role-based)
│   ├── components/         # Layout, UI kit, icons
│   └── pages/              # Dashboard, Checklist, Personnel, Evaluators,
│                           # Sections, History, Reports, Audit Logs, Settings
└── .env                    # Supabase URL + publishable key
```

## Deployment

Build for production with `npm run build` and serve the `dist/` folder from any static host (or deploy to Vercel/Netlify). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the host's environment variables. No backend server is required — the app talks directly to Supabase, and RLS enforces permissions on the server.

---

*CDRRMO DARC Monitoring System · City of Toledo, Cebu · Built for accountability, accuracy, and ease of use.*
