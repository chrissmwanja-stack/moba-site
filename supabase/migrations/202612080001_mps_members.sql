-- MOBA site: let Mwiri Primary School (MPS) people register, not only Mwiri College (BCM) people.
--
-- Runs AFTER 202612070003_admin_email_log.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- What changes
--   * members.school: 'bcm' (Mwiri College, the default, so every existing member stays exactly as they are),
--     'mps' (Mwiri Primary School only) or 'both'.
--   * An MPS-only member has no college house. Their cohort is the year they started P1, and their number is
--       MPS-<year started P1>-<3 digit sequence>        e.g. MPS-2003-014
--     BCM and "both" members keep the existing MWI-<cohort>-<house code>-<sequence> number.
--   * MPS sequences use the existing moba_number_counters table with the code 'MPS' in place of a house code,
--     so they can never clash with a house. No existing row or number is touched.
--   * moba_admin_set_member_school() lets an admin fix the school of an application BEFORE it is approved.
--   * The number-correction function from 202612070002 now understands MPS members.

-- ---------------------------------------------------------------------------
-- 1. The new column
-- ---------------------------------------------------------------------------
alter table public.members
  add column if not exists school text not null default 'bcm';

alter table public.members drop constraint if exists members_school_check;
alter table public.members
  add constraint members_school_check check (school in ('bcm', 'mps', 'both'));

comment on column public.members.school is 'bcm = Mwiri College, mps = Mwiri Primary School only, both = attended both. MPS-only members have no house and an MPS- number.';

-- ---------------------------------------------------------------------------
-- 2. Sign-up trigger: read the school from the sign-up details
-- ---------------------------------------------------------------------------
create or replace function public.moba_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m        jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name   text  := left(btrim(coalesce(m->>'name', '')), 120);
  v_phone  text  := left(btrim(coalesce(m->>'phone', '')), 30);
  v_cohort int;
  v_house  text  := btrim(coalesce(m->>'house', ''));
  v_school text  := btrim(coalesce(m->>'school', 'bcm'));
begin
  if char_length(v_name) < 2 then
    v_name := left(btrim(split_part(coalesce(new.email, ''), '@', 1)), 120);
  end if;
  if char_length(v_name) < 2 then v_name := 'Member'; end if;

  if char_length(v_phone) < 5 then v_phone := null; end if;

  if v_school not in ('bcm', 'mps', 'both') then v_school := 'bcm'; end if;

  if (m->>'cohort') ~ '^\d{4}$' then
    v_cohort := (m->>'cohort')::int;
    if v_cohort not between 1900 and 2100 then v_cohort := null; end if;
  end if;

  -- MPS-only members have no college house.
  if v_school = 'mps' or not exists (select 1 from public.moba_houses h where h.name = v_house) then
    v_house := null;
  end if;

  insert into public.members (user_id, name, email, phone, cohort, house, school)
  values (new.id, v_name, new.email, v_phone, v_cohort::smallint, v_house, v_school)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.moba_handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Approval: issue an MPS- number to MPS-only members, the usual MWI- number to everyone else
-- ---------------------------------------------------------------------------
create or replace function public.moba_set_member_status(p_member_id uuid, p_status text)
returns public.members
language plpgsql
security definer
set search_path = ''
as $$
declare
  r      public.members;
  v_code text;
  v_seq  integer;
begin
  if not (select public.moba_is_admin()) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'active', 'suspended', 'rejected') then
    raise exception 'Unknown status: %', p_status;
  end if;

  select * into r from public.members where id = p_member_id for update;
  if not found then
    raise exception 'Member not found';
  end if;

  if p_status = 'active' and r.moba_number is null then
    if r.school = 'mps' then
      if r.cohort is null then
        raise exception 'Set the year this member started P1 before approving.';
      end if;
      insert into public.moba_number_counters as c (cohort, house_code, last_seq)
      values (r.cohort, 'MPS', 1)
      on conflict (cohort, house_code) do update set last_seq = c.last_seq + 1
      returning c.last_seq into v_seq;

      update public.members
         set moba_number = format('MPS-%s-%s', r.cohort, lpad(v_seq::text, 3, '0')),
             approved_at = now()
       where id = r.id;
    else
      if r.cohort is null then
        raise exception 'Set this member''s cohort year before approving.';
      end if;
      select h.code into v_code from public.moba_houses h where h.name = r.house;
      if v_code is null then
        raise exception 'Set a known house for this member before approving (house is "%").', coalesce(r.house, 'empty');
      end if;

      insert into public.moba_number_counters as c (cohort, house_code, last_seq)
      values (r.cohort, v_code, 1)
      on conflict (cohort, house_code) do update set last_seq = c.last_seq + 1
      returning c.last_seq into v_seq;

      update public.members
         set moba_number = format('MWI-%s-%s-%s', r.cohort, v_code, lpad(v_seq::text, 3, '0')),
             approved_at = now()
       where id = r.id;
    end if;
  end if;

  update public.members set status = p_status where id = r.id returning * into r;
  return r;
end;
$$;

revoke all on function public.moba_set_member_status(uuid, text) from public, anon;
grant execute on function public.moba_set_member_status(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Admin: change the school of an application that has no number yet
-- ---------------------------------------------------------------------------
create or replace function public.moba_admin_set_member_school(p_member_id uuid, p_school text)
returns public.members
language plpgsql security definer set search_path = '' as $$
declare
  m public.members;
begin
  if not (select public.moba_is_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_school not in ('bcm', 'mps', 'both') then raise exception 'Choose Mwiri College, Mwiri Primary School or both.'; end if;

  select * into m from public.members where id = p_member_id for update;
  if not found then raise exception 'Member not found.'; end if;
  if m.moba_number is not null then
    raise exception 'The school is locked after a MOBA number is issued. Use the number correction instead.';
  end if;

  update public.members
     set school = p_school,
         house  = case when p_school = 'mps' then null else house end
   where id = m.id
   returning * into m;
  return m;
end;
$$;

revoke all on function public.moba_admin_set_member_school(uuid, text) from public, anon;
grant execute on function public.moba_admin_set_member_school(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Number correction (from 202612070002) now understands MPS members.
--    For an MPS member only the cohort changes and the house stays empty.
-- ---------------------------------------------------------------------------
create or replace function public.moba_admin_correct_member_number(
  p_member_id uuid, p_cohort smallint, p_house text, p_reason text
)
returns public.members
language plpgsql security definer set search_path = '' as $$
declare
  m        public.members;
  v_house  text := nullif(btrim(p_house), '');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_code   text;
  v_seq    integer;
  v_new    text;
begin
  if not (select public.moba_is_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if char_length(v_reason) not between 5 and 500 then raise exception 'Write a short reason for the correction (5 to 500 characters).'; end if;
  if p_cohort is null or p_cohort not between 1900 and 2100 then raise exception 'Enter a valid cohort year.'; end if;

  select * into m from public.members where id = p_member_id for update;
  if not found then raise exception 'Member not found.'; end if;
  if m.moba_number is null then
    raise exception 'This member has no MOBA number yet. Edit cohort and house directly, then approve them.';
  end if;

  if m.school = 'mps' then
    v_house := null;
    v_code  := 'MPS';
    if p_cohort is not distinct from m.cohort then
      raise exception 'The year is already as entered. Nothing to correct.';
    end if;
  else
    select h.code into v_code from public.moba_houses h where h.name = v_house;
    if v_code is null then raise exception 'Choose a valid MOBA house.'; end if;
    if p_cohort is not distinct from m.cohort and v_house is not distinct from m.house then
      raise exception 'Cohort and house are already as entered. Nothing to correct.';
    end if;
  end if;

  insert into public.moba_number_counters as c (cohort, house_code, last_seq)
  values (p_cohort, v_code, 1)
  on conflict (cohort, house_code) do update set last_seq = c.last_seq + 1
  returning c.last_seq into v_seq;

  if m.school = 'mps' then
    v_new := format('MPS-%s-%s', p_cohort, lpad(v_seq::text, 3, '0'));
  else
    v_new := format('MWI-%s-%s-%s', p_cohort, v_code, lpad(v_seq::text, 3, '0'));
  end if;

  insert into public.member_number_history
    (member_id, changed_by, old_number, new_number, old_cohort, old_house, new_cohort, new_house, reason)
  values (m.id, auth.uid(), m.moba_number, v_new, m.cohort, m.house, p_cohort, v_house, v_reason);

  update public.members set cohort = p_cohort, house = v_house, moba_number = v_new
   where id = m.id returning * into m;
  return m;
end;
$$;

revoke all on function public.moba_admin_correct_member_number(uuid, smallint, text, text) from public, anon;
grant execute on function public.moba_admin_correct_member_number(uuid, smallint, text, text) to authenticated;
