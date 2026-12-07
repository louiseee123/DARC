-- ============================================================
-- CDRRMO DARC MONITORING SYSTEM — SUPABASE DATABASE SETUP
-- ============================================================
-- HOW TO USE:
--   1. Open your Supabase project -> SQL Editor -> New query
--   2. Paste this ENTIRE file and click "Run"
--   3. Wait for "Success" — tables, policies and seed data are created
--   4. Open the CDRRMO DARC app and log in with the seeded accounts below
--
-- This script is SAFE TO RE-RUN: every object uses IF NOT EXISTS /
-- DROP IF EXISTS / ON CONFLICT, so running it again will not duplicate
-- data or fail on objects that already exist.
--
-- SEEDED ACCOUNTS (change these passwords after first login):
--   Super Admin : admin@cdrrmo.toledo.local        / Admin@123
--   Research    : research@cdrrmo.toledo.local     / Eval@123
--   Operations  : operations@cdrrmo.toledo.local   / Eval@123
--   M&E         : me@cdrrmo.toledo.local           / Eval@123
--   EOC & Admin : eocadmin@cdrrmo.toledo.local     / Eval@123
--
-- NOTE: The sample personnel and sample DARC records at the bottom are
--       DEVELOPMENT data only. Replace them with the actual office roster
--       before production use (deactivate or delete the sample personnel
--       from Personnel Management in the app).
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. TABLES
-- ------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role text not null check (role in ('admin','evaluator')),
  account_status text not null default 'active' check (account_status in ('active','disabled')),
  created_at timestamptz not null default now()
);

create table if not exists public.sections (
  id uuid primary key default gen_random_uuid(),
  section_name text not null unique,
  description text,
  status text not null default 'active' check (status in ('active','inactive')),
  created_at timestamptz not null default now()
);

create table if not exists public.evaluator_assignments (
  id uuid primary key default gen_random_uuid(),
  evaluator_id uuid not null references public.profiles(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique (evaluator_id, section_id)
);

-- Employee IDs auto-increment: CDRRMO-0001, CDRRMO-0002, …
create sequence if not exists public.personnel_employee_seq start with 1;

create table if not exists public.personnel (
  id uuid primary key default gen_random_uuid(),
  employee_id text default ('CDRRMO-' || lpad(nextval('public.personnel_employee_seq')::text, 4, '0')),
  full_name text not null,
  designation text,
  section_id uuid not null references public.sections(id) on delete restrict,
  employment_status text not null default 'active' check (employment_status in ('active','inactive')),
  created_at timestamptz not null default now()
);

create unique index if not exists personnel_employee_id_unique
  on public.personnel (employee_id)
  where employee_id is not null;

create table if not exists public.darc_records (
  id uuid primary key default gen_random_uuid(),
  personnel_id uuid not null references public.personnel(id) on delete cascade,
  section_id uuid not null references public.sections(id) on delete restrict,
  reporting_date date not null,
  submission_status text not null check (submission_status in ('submitted','not_submitted','exempt')),
  exemption_reason text,
  remarks text,
  evaluator_id uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (personnel_id, reporting_date)
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  user_name text,
  action text not null,
  affected_table text,
  affected_record_id text,
  previous_value text,
  new_value text,
  created_at timestamptz not null default now()
);

create table if not exists public.system_settings (
  id uuid primary key default gen_random_uuid(),
  setting_name text not null unique,
  setting_value text,
  updated_at timestamptz not null default now()
);

-- indexes
create index if not exists idx_personnel_section on public.personnel(section_id);
create index if not exists idx_records_date on public.darc_records(reporting_date);
create index if not exists idx_records_section_date on public.darc_records(section_id, reporting_date);
create index if not exists idx_records_personnel on public.darc_records(personnel_id);
create index if not exists idx_audit_created on public.audit_logs(created_at desc);
create index if not exists idx_assign_evaluator on public.evaluator_assignments(evaluator_id);

-- auto updated_at trigger
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_darc_records_updated on public.darc_records;
create trigger trg_darc_records_updated
  before update on public.darc_records
  for each row execute function public.set_updated_at();

drop trigger if exists trg_settings_updated on public.system_settings;
create trigger trg_settings_updated
  before update on public.system_settings
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- 2. HELPER FUNCTIONS (role checks used by RLS)
-- ------------------------------------------------------------

create or replace function public.get_my_role()
returns text language sql security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public as $$
  select coalesce(public.get_my_role() = 'admin', false);
$$;

create or replace function public.can_access_section(p_section_id uuid)
returns boolean language sql security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.evaluator_assignments ea
    where ea.evaluator_id = auth.uid() and ea.section_id = p_section_id
  );
$$;

grant execute on function public.get_my_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.can_access_section(uuid) to authenticated;

-- ------------------------------------------------------------
-- 3. ROW LEVEL SECURITY
-- ------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.sections enable row level security;
alter table public.evaluator_assignments enable row level security;
alter table public.personnel enable row level security;
alter table public.darc_records enable row level security;
alter table public.audit_logs enable row level security;
alter table public.system_settings enable row level security;

-- profiles
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select to authenticated using (auth.uid() is not null);
drop policy if exists "profiles_insert" on public.profiles;
create policy "profiles_insert" on public.profiles
  for insert to authenticated with check (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles
  for update to authenticated using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());
drop policy if exists "profiles_delete" on public.profiles;
create policy "profiles_delete" on public.profiles
  for delete to authenticated using (public.is_admin());

-- sections
drop policy if exists "sections_select" on public.sections;
create policy "sections_select" on public.sections
  for select to authenticated using (auth.uid() is not null);
drop policy if exists "sections_write" on public.sections;
create policy "sections_write" on public.sections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- evaluator_assignments
drop policy if exists "assignments_select" on public.evaluator_assignments;
create policy "assignments_select" on public.evaluator_assignments
  for select to authenticated using (auth.uid() is not null);
drop policy if exists "assignments_write" on public.evaluator_assignments;
create policy "assignments_write" on public.evaluator_assignments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- personnel
drop policy if exists "personnel_select" on public.personnel;
create policy "personnel_select" on public.personnel
  for select to authenticated using (auth.uid() is not null);
drop policy if exists "personnel_write" on public.personnel;
create policy "personnel_write" on public.personnel
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- darc_records
drop policy if exists "records_select" on public.darc_records;
create policy "records_select" on public.darc_records
  for select to authenticated using (public.can_access_section(section_id));
drop policy if exists "records_insert" on public.darc_records;
create policy "records_insert" on public.darc_records
  for insert to authenticated with check (public.can_access_section(section_id));
drop policy if exists "records_update" on public.darc_records;
create policy "records_update" on public.darc_records
  for update to authenticated using (public.can_access_section(section_id))
  with check (public.can_access_section(section_id));
drop policy if exists "records_delete" on public.darc_records;
create policy "records_delete" on public.darc_records
  for delete to authenticated using (public.is_admin());

-- audit_logs (append-only; admin read)
drop policy if exists "audit_select" on public.audit_logs;
create policy "audit_select" on public.audit_logs
  for select to authenticated using (public.is_admin());
drop policy if exists "audit_insert" on public.audit_logs;
create policy "audit_insert" on public.audit_logs
  for insert to authenticated with check (auth.uid() is not null);

-- system_settings
drop policy if exists "settings_select" on public.system_settings;
create policy "settings_select" on public.system_settings
  for select to authenticated using (auth.uid() is not null);
drop policy if exists "settings_write" on public.system_settings;
create policy "settings_write" on public.system_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- table privileges for the authenticated role
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ------------------------------------------------------------
-- 4. SEED: SECTIONS
-- ------------------------------------------------------------

insert into public.sections (id, section_name, description) values
  ('b0000000-0000-0000-0000-000000000001', 'Research and Planning', 'Research, planning and risk assessment activities'),
  ('b0000000-0000-0000-0000-000000000002', 'Operations', 'Emergency response and field operations'),
  ('b0000000-0000-0000-0000-000000000003', 'Monitoring and Evaluation', 'Monitoring, evaluation and reporting'),
  ('b0000000-0000-0000-0000-000000000004', 'Emergency Operations Center', 'EOC coordination, dispatch and communications'),
  ('b0000000-0000-0000-0000-000000000005', 'Administration', 'Administrative and support services')
on conflict (id) do nothing;

-- ------------------------------------------------------------
-- 5. SEED: USERS (auth.users + profiles)
-- ------------------------------------------------------------

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('a0000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'admin@cdrrmo.toledo.local', crypt('Admin@123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'research@cdrrmo.toledo.local', crypt('Eval@123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'operations@cdrrmo.toledo.local', crypt('Eval@123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'me@cdrrmo.toledo.local', crypt('Eval@123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('a0000000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'eocadmin@cdrrmo.toledo.local', crypt('Eval@123', gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do update set
  encrypted_password = excluded.encrypted_password,
  email_confirmed_at = excluded.email_confirmed_at,
  aud = excluded.aud,
  role = excluded.role;

insert into public.profiles (id, full_name, email, role) values
  ('a0000000-0000-0000-0000-000000000001', 'City DRRM Officer', 'admin@cdrrmo.toledo.local', 'admin'),
  ('a0000000-0000-0000-0000-000000000002', 'Research & Planning Evaluator', 'research@cdrrmo.toledo.local', 'evaluator'),
  ('a0000000-0000-0000-0000-000000000003', 'Operations Evaluator', 'operations@cdrrmo.toledo.local', 'evaluator'),
  ('a0000000-0000-0000-0000-000000000004', 'Monitoring & Evaluation Evaluator', 'me@cdrrmo.toledo.local', 'evaluator'),
  ('a0000000-0000-0000-0000-000000000005', 'EOC & Administration Evaluator', 'eocadmin@cdrrmo.toledo.local', 'evaluator')
on conflict (id) do nothing;

-- evaluator -> section assignments
insert into public.evaluator_assignments (evaluator_id, section_id) values
  ('a0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001'),
  ('a0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002'),
  ('a0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000004'),
  ('a0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000005')
on conflict (evaluator_id, section_id) do nothing;

-- ------------------------------------------------------------
-- 6. SEED: SAMPLE PERSONNEL  (development data — replace with actual roster)
-- ------------------------------------------------------------

insert into public.personnel (full_name, designation, section_id)
select v.full_name, v.designation, v.section_id::uuid
from (values
  -- Research and Planning
  ('Juan Dela Cruz', 'Planning Officer II', 'b0000000-0000-0000-0000-000000000001'),
  ('Maria Clara Santos', 'Research Assistant', 'b0000000-0000-0000-0000-000000000001'),
  ('Jose Rizal', 'Statistician I', 'b0000000-0000-0000-0000-000000000001'),
  ('Ana Lim', 'Planning Officer I', 'b0000000-0000-0000-0000-000000000001'),
  ('Pedro Reyes', 'Research Aide', 'b0000000-0000-0000-0000-000000000001'),
  ('Rosa Villanueva', 'Administrative Aide IV', 'b0000000-0000-0000-0000-000000000001'),
  -- Operations
  ('Carlos Mendoza', 'Operations Officer', 'b0000000-0000-0000-0000-000000000002'),
  ('Miguel Torres', 'Rescue Team Leader', 'b0000000-0000-0000-0000-000000000002'),
  ('Sofia Aquino', 'Emergency Responder', 'b0000000-0000-0000-0000-000000000002'),
  ('Ricardo Flores', 'Driver / Operator', 'b0000000-0000-0000-0000-000000000002'),
  ('Elena Ramos', 'Communications Officer', 'b0000000-0000-0000-0000-000000000002'),
  ('Antonio Garcia', 'Rescue Personnel', 'b0000000-0000-0000-0000-000000000002'),
  -- Monitoring and Evaluation
  ('Grace Lim', 'M&E Officer', 'b0000000-0000-0000-0000-000000000003'),
  ('Daniel Cruz', 'Monitoring Staff', 'b0000000-0000-0000-0000-000000000003'),
  ('Faith Villanueva', 'Evaluation Assistant', 'b0000000-0000-0000-0000-000000000003'),
  ('Mark Anthony Reyes', 'Data Encoder', 'b0000000-0000-0000-0000-000000000003'),
  ('Joy Santos', 'M&E Aide', 'b0000000-0000-0000-0000-000000000003'),
  -- Emergency Operations Center
  ('Ramon Dela Peña', 'EOC Manager', 'b0000000-0000-0000-0000-000000000004'),
  ('Liza Soberano', 'Dispatcher', 'b0000000-0000-0000-0000-000000000004'),
  ('Carlo Aquino', 'Radio Operator', 'b0000000-0000-0000-0000-000000000004'),
  ('Nadia Rahman', 'EOC Assistant', 'b0000000-0000-0000-0000-000000000004'),
  ('Victor Salazar', 'Duty Officer', 'b0000000-0000-0000-0000-000000000004'),
  -- Administration
  ('Teresa Mendoza', 'Administrative Officer', 'b0000000-0000-0000-0000-000000000005'),
  ('Kevin Tan', 'HR Staff', 'b0000000-0000-0000-0000-000000000005'),
  ('April Rose Flores', 'Records Officer', 'b0000000-0000-0000-0000-000000000005'),
  ('Samuel Ortiz', 'Utility Worker', 'b0000000-0000-0000-0000-000000000005'),
  ('Liza Mercado', 'Finance Aide', 'b0000000-0000-0000-0000-000000000005')
) as v(full_name, designation, section_id)
where not exists (
  select 1 from public.personnel p
  where p.full_name = v.full_name and p.section_id = v.section_id::uuid
);

-- ------------------------------------------------------------
-- 7. SEED: SAMPLE DARC RECORDS for the last 3 days (development data)
-- ------------------------------------------------------------

with days as (
  select generate_series(current_date - 3, current_date - 1, interval '1 day')::date as d
),
ranked as (
  select p.id as personnel_id, p.section_id, days.d,
         row_number() over (order by p.full_name, days.d) as rn
  from public.personnel p cross join days
  where p.employment_status = 'active'
)
insert into public.darc_records (personnel_id, section_id, reporting_date, submission_status, exemption_reason, evaluator_id, verified_at)
select r.personnel_id, r.section_id, r.d,
  case
    when r.rn % 11 = 0 then 'exempt'
    when r.rn % 7 = 0 then 'not_submitted'
    else 'submitted'
  end,
  case when r.rn % 11 = 0 then 'Official Business' end,
  (select ea.evaluator_id from public.evaluator_assignments ea where ea.section_id = r.section_id limit 1),
  now()
from ranked r
on conflict (personnel_id, reporting_date) do nothing;

-- ------------------------------------------------------------
-- 8. SEED: SYSTEM SETTINGS
-- ------------------------------------------------------------

insert into public.system_settings (setting_name, setting_value) values
  ('office_name', 'City Disaster Risk Reduction and Management Office'),
  ('submission_deadline', '17:00'),
  ('late_submission_allowed', 'true'),
  ('reporting_period', 'daily')
on conflict (setting_name) do nothing;

-- ============================================================
-- DONE. The CDRRMO DARC Monitoring System database is ready.
-- ============================================================
