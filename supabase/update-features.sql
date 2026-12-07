-- ============================================================
-- CDRRMO DARC — FEATURE UPDATE (run once in SQL Editor)
-- ============================================================
-- Enables:
--   1. Section checklist on the registration form
--      (unauthenticated users can read the section list)
--   2. Evaluators assigning themselves to sections at registration
--   3. Evaluators adding/editing personnel in their sections
--
-- Safe to re-run.
-- ============================================================

-- 1. Let the login/registration page read sections before sign-in.
grant select on public.sections to anon;
drop policy if exists "sections_select_anon" on public.sections;
create policy "sections_select_anon" on public.sections
  for select to anon using (true);

-- 2. Let a user assign themselves to sections during registration.
drop policy if exists "assignments_insert_self" on public.evaluator_assignments;
create policy "assignments_insert_self" on public.evaluator_assignments
  for insert to authenticated with check (evaluator_id = auth.uid());

-- 3. Let evaluators add/edit personnel, but only in sections they
--    are assigned to (admins keep full access).
drop policy if exists "personnel_write" on public.personnel;
create policy "personnel_write" on public.personnel
  for all to authenticated
  using (public.is_admin() or public.can_access_section(section_id))
  with check (public.is_admin() or public.can_access_section(section_id));

-- ============================================================
-- DONE.
-- ============================================================
