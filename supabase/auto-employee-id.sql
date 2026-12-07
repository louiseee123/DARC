-- ============================================================
-- Auto-incrementing Employee ID
-- Run this once in the Supabase SQL Editor.
--
-- Result: every new personnel row gets an ID like CDRRMO-0001,
-- CDRRMO-0002, … automatically. Existing blank IDs are backfilled.
-- Manually entered IDs are preserved.
-- ============================================================

-- 1. Sequence used to generate the next number.
create sequence if not exists public.personnel_employee_seq start with 1;

-- 2. Make the column default to the generated ID. A column default is only
--    applied when the INSERT omits employee_id, so leaving the field blank
--    in the app is exactly what triggers it.
alter table public.personnel
  alter column employee_id
  set default ('CDRRMO-' || lpad(nextval('public.personnel_employee_seq')::text, 4, '0'));

-- 3. Backfill personnel that currently have no ID.
update public.personnel
set employee_id = 'CDRRMO-' || lpad(nextval('public.personnel_employee_seq')::text, 4, '0')
where employee_id is null or btrim(employee_id) = '';

-- 4. Move the sequence past any manually entered numbers so the next
--    generated ID can never collide with an existing one.
select setval(
  'public.personnel_employee_seq',
  coalesce(
    (select max(nullif(regexp_replace(employee_id, '\D', '', 'g'), '')::bigint)
     from public.personnel),
    0
  ) + 1,
  false
);

-- 5. Guard against duplicates (safe to skip if you allow duplicates).
create unique index if not exists personnel_employee_id_unique
  on public.personnel (employee_id)
  where employee_id is not null;

-- 6. Verify.
select employee_id, full_name, created_at
from public.personnel
order by created_at
limit 20;
