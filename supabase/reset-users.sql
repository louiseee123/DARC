-- ============================================================
-- CDRRMO DARC — RESET BROKEN ACCOUNTS (run FIRST)
-- ============================================================
-- The seed accounts were created with SQL crypt() hashes that
-- Supabase's GoTrue cannot verify, so login fails. This script
-- removes those broken accounts (and their profiles) so you can
-- recreate them cleanly through the Dashboard.
--
-- Run this in: Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- AFTER running this, do the following:
--   1. Go to Authentication -> Users -> "Add user"
--   2. Create the 5 accounts (email + password, check
--      "Auto Confirm User"):
--        admin@cdrrmo.toledo.local        / Admin@123
--        research@cdrrmo.toledo.local     / Eval@123
--        operations@cdrrmo.toledo.local   / Eval@123
--        me@cdrrmo.toledo.local           / Eval@123
--        eocadmin@cdrrmo.toledo.local     / Eval@123
--   3. Run fix-login.sql to link them to profiles & sections.
--   4. Sign in to the app.
--
-- Sections, personnel, and DARC records are NOT affected.
-- ============================================================

-- Delete the broken seed accounts. This cascades to their
-- profiles and evaluator assignments.
delete from auth.users
where email in (
  'admin@cdrrmo.toledo.local',
  'research@cdrrmo.toledo.local',
  'operations@cdrrmo.toledo.local',
  'me@cdrrmo.toledo.local',
  'eocadmin@cdrrmo.toledo.local'
);

-- Verify: this should return 0 rows (accounts removed).
select email from auth.users where email like '%@cdrrmo.toledo.local';

-- ============================================================
-- DONE. Now create the accounts via the Dashboard (see steps above).
-- ============================================================
