# DARC Deployment

## Live site

| | |
|---|---|
| **Production URL** | https://cdrrmo-darc.vercel.app |
| Vercel project | `cdrrmo-darc` (`prj_N7Ro69tOv1sO1ra2DOgv1A66UHna`) |
| Vercel team | `louiseee123's projects` (`team_uqSE2d25juRd34i0gHubJJPv`) |
| Git repo | https://github.com/louiseee123/DARC (`main`) |
| Auto-deploy | every push to `main` builds and promotes to production |

## Database / auth

| | |
|---|---|
| Supabase project | `gefbhzdiodnbnfenhgcg` (ap-southeast-2, ACTIVE_HEALTHY) |
| API URL | https://gefbhzdiodnbnfenhgcg.supabase.co |
| Auth site URL | https://cdrrmo-darc.vercel.app |
| Allowed redirects | the three `*.vercel.app` aliases + `http://localhost:3000` |
| Signups | enabled, email auto-confirm on (accounts are created in-app) |

Users are managed in **Settings → User & Evaluator Management** inside the app, or in the
Supabase dashboard. No test/seed accounts are shipped.

## Environment variables (set in Vercel, all targets)

| Key | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://gefbhzdiodnbnfenhgcg.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | publishable anon key (`sb_publishable_…`) |

For local development, copy `.env.example` to `.env` and fill in the same two values,
then `npm install && npm run dev` (http://localhost:3000).

## Deploying a change

```bash
git add -A && git commit -m "your message"
git push origin main          # Vercel picks it up automatically
```

Build a release locally first if you want to be safe: `npm run build`.

## Notes

- `vercel.json` supplies the SPA rewrite so deep links such as `/analytics` or
  `/personnel` reload correctly, plus long-cache headers for `/assets/*` and
  `must-revalidate` for `sw.js`.
- The database schema (tables, functions, RLS policies, auto-incrementing
  `CDRRMO-####` employee IDs) is already applied to the live project. **Do not re-run
  `supabase/schema.sql`** — it would collide with existing objects. The scripts in
  `supabase/` are kept as documentation / disaster recovery only.
- Offline queue and PWA install work on the deployed domain because `sw.js` and
  `manifest.webmanifest` are served from the site root.
