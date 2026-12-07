# CDRRMO DARC — Tier 2 & 3 Feature Pack

Everything below is implemented in the app. Two items need one-time setup in Supabase.

---

## 1. Setup checklist (do these two SQL scripts)

| Script | What it enables | Required? |
|---|---|---|
| `supabase/personnel-transfers.sql` | Transfer history + secure `transfer_personnel()` function | Yes, for the Transfer button |

Already applied earlier and still needed: `schema.sql`, `update-features.sql`, `auto-employee-id.sql`.

---

## 2. What was added

### Live Board (Kiosk mode)
Sidebar → **Live Board (Kiosk)**. Full-screen compliance display with a live clock, overall ring
gauge, per-section bars, and two scrolling panels (not submitted / awaiting verification).
Auto-refreshes every 30 seconds. Click **Exit** (bottom right) to leave.
Built for a monitor in the EOC or a projector during briefings.

### At-risk personnel
Dashboard panel listing anyone with **3 or more missed submissions in the last 7 reporting days**,
with their current streak. Also filterable in Analytics (**At risk** pill) where those rows are
flagged with a red edge.

### Streaks
Consecutive submitted days per person. Shown as a chip in the Analytics personnel table
(gold at 5+ days) and on Dashboard at-risk rows.

### Evaluator timeliness
Analytics → **Evaluator Timeliness** table. For each evaluator: records marked, how many were on
time, median delay versus the submission deadline ("35m late", "1h 20m early"), and on-time rate.
This separates "personnel missed" from "evaluator marked late".

### Blank printable checklist
Daily Checklist → **Blank form** button. Prints an official-header paper form with the section
roster, tick boxes for Submitted / Not Submitted / Exempt, remarks column, and signature lines.
For field use when there is no signal.

### Offline queue + installable app
The checklist keeps working when the connection drops: a failed save is queued in browser storage,
shown as an amber "N queued offline" badge, and replayed automatically when the browser comes back
online or regains focus. The app is now an installable PWA (manifest + service worker + icons),
so it can be added to a phone's home screen. The service worker only runs in the production build.

### Certificate of Compliance
Reports → **Certificate of Compliance**. Choose a section and period. If the section is at 100%,
you get a bordered certificate with both logos, the government header, the section name,
period, and signature blocks — downloadable as PDF or printable. Below 100% the page explains
what's missing instead of producing the certificate.

### Personnel transfer history
Personnel → **Transfer** (Super Admin only). Pick the destination section, effective date, and a
reason. The move is atomic on the server (history row + roster update, or neither) and only the
Super Admin can call it. Click any section chip in the Personnel table to see that person's
transfer trail. Past DARC records stay filed under the section they were submitted to.

### Dark mode
Moon/sun button in the top bar. Remembered per browser.

### Command palette
**Ctrl/Cmd + K** from anywhere: jump to any page, switch theme, open the kiosk, change password,
log out. Arrow keys to move, Enter to run, Esc to close.

---

## 3. Files added

```
supabase/personnel-transfers.sql          transfer table, RLS, transfer_personnel() RPC
src/pages/Kiosk.jsx                       full-screen live board
src/components/CommandPalette.jsx         Ctrl+K palette
src/lib/offline.js                        offline queue + replay
public/manifest.webmanifest               PWA manifest
public/sw.js                              service worker (app shell cache)
public/assets/icon-192.png, icon-512.png  PWA icons
```
