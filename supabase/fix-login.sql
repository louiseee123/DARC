-- ============================================================
-- CDRRMO DARC — LOGIN FIX (one-step, no Dashboard needed)
-- ============================================================
-- Run this in: Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- WHY: Password hashes made by SQL crypt() do not verify in
--      Supabase's GoTrue, so login fails. This script uses
--      pre-computed, GoTrue-compatible bcrypt hashes instead.
--
-- It removes any broken seed accounts and recreates them cleanly,
-- then rebuilds their profiles and section assignments.
-- Sections, personnel, and DARC records are NOT affected.
--
-- After running, sign in with:
--   Super Admin : admin@cdrrmo.toledo.local   / Admin@123
--   Evaluators  : Eval@123
-- ============================================================

-- 1. Remove any existing seed accounts (cascades to profiles
--    and evaluator assignments). Safe even if none exist.
delete from auth.users
where email in (
  'admin@cdrrmo.toledo.local',
  'research@cdrrmo.toledo.local',
  'operations@cdrrmo.toledo.local',
  'me@cdrrmo.toledo.local',
  'eocadmin@cdrrmo.toledo.local'
);

-- 2. Recreate the auth users with GoTrue-compatible bcrypt hashes.
--    (Hashes below are pre-computed bcrypt for the seed passwords.)
insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'admin@cdrrmo.toledo.local',      '$2b$10$JEiRpf8OAInhes5/nZ/wf.Z192w8flJeYY/DHhEQ52miyIAZBLcJi', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'research@cdrrmo.toledo.local',   '$2b$10$S7bb2u7lN8C5kGgVLE8X.O6NCxDFIbrJuWsG6n7JViQwAvM37RDjG', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'operations@cdrrmo.toledo.local', '$2b$10$S7bb2u7lN8C5kGgVLE8X.O6NCxDFIbrJuWsG6n7JViQwAvM37RDjG', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'me@cdrrmo.toledo.local',         '$2b$10$S7bb2u7lN8C5kGgVLE8X.O6NCxDFIbrJuWsG6n7JViQwAvM37RDjG', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'eocadmin@cdrrmo.toledo.local',   '$2b$10$S7bb2u7lN8C5kGgVLE8X.O6NCxDFIbrJuWsG6n7JViQwAvM37RDjG', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now());

-- 3. Recreate the profiles
insert into public.profiles (id, full_name, email, role) values
  ('a0000000-0000-0000-0000-000000000001', 'City DRRM Officer', 'admin@cdrrmo.toledo.local', 'admin'),
  ('a0000000-0000-0000-0000-000000000002', 'Research & Planning Evaluator', 'research@cdrrmo.toledo.local', 'evaluator'),
  ('a0000000-0000-0000-0000-000000000003', 'Operations Evaluator', 'operations@cdrrmo.toledo.local', 'evaluator'),
  ('a0000000-0000-0000-0000-000000000004', 'Monitoring & Evaluation Evaluator', 'me@cdrrmo.toledo.local', 'evaluator'),
  ('a0000000-0000-0000-0000-000000000005', 'EOC & Administration Evaluator', 'eocadmin@cdrrmo.toledo.local', 'evaluator');

-- 4. Recreate the evaluator -> section assignments
insert into public.evaluator_assignments (evaluator_id, section_id) values
  ('a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002'),
  ('a0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000004'),
  ('a0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000005');

-- 5. Verify: this should return 5 rows, all confirmed = true.
select email, email_confirmed_at is not null as confirmed
from auth.users
where email like '%@cdrrmo.toledo.local'
order by email;

-- ============================================================
-- DONE. Now sign in to the app.
-- ============================================================
