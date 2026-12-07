-- ============================================================
-- Personnel transfer history
-- Run once in the Supabase SQL Editor.
--
-- Moving somebody between sections now leaves a permanent trail:
-- who moved, from where, to where, when, and why.
-- Historical DARC records keep the section they were filed under.
-- ============================================================

create table if not exists public.personnel_transfers (
  id uuid primary key default gen_random_uuid(),
  personnel_id uuid not null references public.personnel(id) on delete cascade,
  from_section_id uuid references public.sections(id) on delete set null,
  to_section_id uuid not null references public.sections(id) on delete restrict,
  effective_date date not null default current_date,
  note text,
  moved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists personnel_transfers_person_idx
  on public.personnel_transfers (personnel_id, created_at desc);

alter table public.personnel_transfers enable row level security;

-- Read: admins, plus evaluators who can access either side of the move.
drop policy if exists transfers_read on public.personnel_transfers;
create policy transfers_read on public.personnel_transfers
  for select using (
    public.is_admin()
    or public.can_access_section(from_section_id)
    or public.can_access_section(to_section_id)
  );

-- No direct writes: everything goes through transfer_personnel() below.
drop policy if exists transfers_write on public.personnel_transfers;

-- ------------------------------------------------------------
-- Atomic transfer: records history AND moves the person, or does
-- neither. Permissions are checked on the server.
-- ------------------------------------------------------------
create or replace function public.transfer_personnel(
  p_personnel_id uuid,
  p_to_section uuid,
  p_effective_date date default current_date,
  p_note text default null
)
returns public.personnel
language plpgsql
security definer
set search_path = public
as $$
declare
  v_person public.personnel;
  v_from uuid;
begin
  if not public.is_admin() then
    raise exception 'Only the Super Admin can transfer personnel between sections.'
      using errcode = '42501';
  end if;

  select * into v_person from public.personnel where id = p_personnel_id;
  if not found then
    raise exception 'Personnel not found.';
  end if;

  v_from := v_person.section_id;
  if v_from = p_to_section then
    raise exception 'This personnel is already assigned to that section.';
  end if;

  insert into public.personnel_transfers (
    personnel_id, from_section_id, to_section_id, effective_date, note, moved_by
  ) values (
    p_personnel_id, v_from, p_to_section, coalesce(p_effective_date, current_date), p_note, auth.uid()
  );

  update public.personnel
     set section_id = p_to_section
   where id = p_personnel_id
  returning * into v_person;

  return v_person;
end;
$$;

grant execute on function public.transfer_personnel(uuid, uuid, date, text) to authenticated;

-- Verify
select t.effective_date, p.full_name, f.section_name as from_section, s2.section_name as to_section, t.note
from public.personnel_transfers t
join public.personnel p on p.id = t.personnel_id
left join public.sections f on f.id = t.from_section_id
join public.sections s2 on s2.id = t.to_section_id
order by t.created_at desc
limit 20;
