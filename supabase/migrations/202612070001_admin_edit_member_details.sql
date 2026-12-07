-- MOBA site: let an administrator correct a member's details from Admin > Member register.
--
-- Runs AFTER 202612060002_close_direct_order_insert.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- Until now an admin could change only cohort, house, "Subscribed until" and "Life member" on a member card.
-- Name, phone, contact email and the profile fields (year left, location, profession, "happy to help with")
-- could be changed only by the member. This adds one guarded function that updates them all in one go.
--
-- Rules kept from before
--   * Admins only (editors manage website content, not members).
--   * Cohort and house stay locked once a permanent MOBA number exists: the number is built from them.
--     Sending the same values is fine; sending different ones is refused with the usual message.
--   * The profile photo is never touched here.
--   * The email saved here is the register's contact copy. It does NOT change the address the member signs in with.
--   * Changes are written to the activity log (field names only, never the personal details), under the
--     editor chosen on the "Who is editing?" screen. member_profiles is added to that log below.

create or replace function public.moba_admin_update_member_details(
  p_member_id  uuid,
  p_name       text,
  p_email      text,
  p_phone      text,
  p_cohort     smallint,
  p_house      text,
  p_year_left  smallint,
  p_location   text,
  p_profession text,
  p_help_with  text[]
)
returns public.members
language plpgsql security definer set search_path = '' as $$
declare
  m          public.members;
  v_name     text := btrim(coalesce(p_name, ''));
  v_email    text := nullif(btrim(p_email), '');
  v_phone    text := nullif(btrim(p_phone), '');
  v_house    text := nullif(btrim(p_house), '');
  v_location text := nullif(btrim(p_location), '');
  v_prof     text := nullif(btrim(p_profession), '');
  v_help     text[] := coalesce(p_help_with, '{}'::text[]);
begin
  if not (select public.moba_is_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;

  if char_length(v_name) not between 2 and 120 then raise exception 'Name must be 2 to 120 characters.'; end if;
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Enter a valid email address, or leave it empty.';
  end if;
  if v_phone is not null and char_length(v_phone) not between 5 and 30 then raise exception 'Phone number must be 5 to 30 characters.'; end if;
  if p_cohort is not null and p_cohort not between 1900 and 2100 then raise exception 'Invalid cohort year.'; end if;
  if v_house is not null and not exists (select 1 from public.moba_houses where name = v_house) then raise exception 'Choose a valid MOBA house.'; end if;
  if p_year_left is not null and p_year_left not between 1900 and 2100 then raise exception 'Invalid year left.'; end if;
  if v_location is not null and char_length(v_location) > 120 then raise exception 'Location is too long.'; end if;
  if v_prof is not null and char_length(v_prof) > 160 then raise exception 'Profession is too long.'; end if;
  if cardinality(v_help) > 10 or exists (
    select 1 from unnest(v_help) x
    where x not in ('Mentoring current students', 'Association projects', 'Reunions and events', 'Professional networking')
  ) then raise exception 'Invalid help preference.'; end if;

  select * into m from public.members where id = p_member_id for update;
  if not found then raise exception 'Member not found.'; end if;

  if m.moba_number is not null and (p_cohort is distinct from m.cohort or v_house is distinct from m.house) then
    raise exception 'Cohort and house are locked after a permanent MOBA number is issued. Contact the secretary for a verified number correction.';
  end if;

  update public.members
     set name = v_name, email = v_email, phone = v_phone, cohort = p_cohort, house = v_house
   where id = m.id
   returning * into m;

  insert into public.member_profiles (user_id, year_left, location, profession, help_with, updated_at)
  values (m.user_id, p_year_left, v_location, v_prof, v_help, now())
  on conflict (user_id) do update set
    year_left = excluded.year_left, location = excluded.location, profession = excluded.profession,
    help_with = excluded.help_with, updated_at = now();   -- avatar_path is deliberately left alone

  return m;
end;
$$;

revoke all on function public.moba_admin_update_member_details(uuid, text, text, text, smallint, text, smallint, text, text, text[]) from public, anon;
grant execute on function public.moba_admin_update_member_details(uuid, text, text, text, smallint, text, smallint, text, text, text[]) to authenticated;

-- Profile edits by staff go in the activity log too (field names only). Members editing their own profile are not logged.
drop trigger if exists moba_audit on public.member_profiles;
create trigger moba_audit
  after insert or update or delete on public.member_profiles
  for each row execute function public.moba_audit_row('fields');
