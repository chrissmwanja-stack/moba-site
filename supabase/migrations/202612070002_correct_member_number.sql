-- MOBA site: let an administrator correct a member's cohort or house AFTER a MOBA number was issued.
--
-- Runs AFTER 202612070001_admin_edit_member_details.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- Why: the MOBA number is built from cohort and house (MWI-<cohort>-<house code>-<sequence>), so both are locked
-- once a number exists. When the register was wrong from the start (for example a member who registered with the
-- wrong cohort), the number is wrong too. This function fixes both together, in one deliberate step:
--   * admins only, and a written reason is required;
--   * a NEW number is issued from the counter for the corrected cohort + house, so numbers are never reused;
--   * the old number is kept in member_number_history, so the change can always be explained;
--   * the change is also written to the activity log under the editor chosen on "Who is editing?".
-- Cards, receipts or contributions that already show the old number keep showing it: tell the member their new number.

create table if not exists public.member_number_history (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id) on delete cascade,
  changed_at  timestamptz not null default now(),
  changed_by  uuid references auth.users(id),
  old_number  text not null,
  new_number  text not null,
  old_cohort  smallint,
  old_house   text,
  new_cohort  smallint,
  new_house   text,
  reason      text not null check (char_length(btrim(reason)) between 5 and 500)
);
create index if not exists member_number_history_member_idx on public.member_number_history (member_id, changed_at desc);

alter table public.member_number_history enable row level security;
revoke all on public.member_number_history from anon, authenticated;
grant select on public.member_number_history to authenticated;
drop policy if exists "admins read number history" on public.member_number_history;
create policy "admins read number history" on public.member_number_history
  for select to authenticated using ((select public.moba_is_admin()));
-- No insert/update/delete policies: only the function below writes to it.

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
  select h.code into v_code from public.moba_houses h where h.name = v_house;
  if v_code is null then raise exception 'Choose a valid MOBA house.'; end if;

  select * into m from public.members where id = p_member_id for update;
  if not found then raise exception 'Member not found.'; end if;
  if m.moba_number is null then
    raise exception 'This member has no MOBA number yet. Edit cohort and house directly, then approve them.';
  end if;
  if p_cohort is not distinct from m.cohort and v_house is not distinct from m.house then
    raise exception 'Cohort and house are already as entered. Nothing to correct.';
  end if;

  insert into public.moba_number_counters as c (cohort, house_code, last_seq)
  values (p_cohort, v_code, 1)
  on conflict (cohort, house_code) do update set last_seq = c.last_seq + 1
  returning c.last_seq into v_seq;
  v_new := format('MWI-%s-%s-%s', p_cohort, v_code, lpad(v_seq::text, 3, '0'));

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
