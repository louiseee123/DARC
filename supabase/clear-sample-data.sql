-- ============================================================
-- CDRRMO DARC — REMOVE ALL PERSONNEL (clean slate)
-- ============================================================
-- Deletes every personnel record and, by cascade, all of their
-- DARC records. Use this to wipe the seeded sample personnel
-- before entering the real roster.
--
-- WARNING: this removes ALL personnel, not just samples.
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================

delete from public.personnel;

-- Verify: should return 0.
select count(*) as personnel_remaining from public.personnel;
