-- MOBA site: the house is spelled "Wako", not "Waako".
--
-- Runs AFTER 202611300002_life_members.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- An earlier migration renamed the house from Wako to Waako. This puts it back to Wako everywhere the database
-- stores it: the house list, members, profile-change requests and leadership cards.
--
-- The 3-letter code in MOBA numbers (MWI-<cohort>-<code>-<seq>) never changes once a number is issued:
--   * if any member already has a number using WAA, the code stays WAA, so those numbers and their counters stay valid;
--   * otherwise the code goes back to the natural WAK.

do $$
begin
  if exists (select 1 from public.moba_houses where name = 'Waako')
     and not exists (select 1 from public.moba_houses where name = 'Wako') then
    if exists (select 1 from public.members where moba_number like '%-WAA-%') then
      update public.moba_houses set name = 'Wako' where name = 'Waako';
    else
      update public.moba_houses set name = 'Wako', code = 'WAK' where name = 'Waako';
    end if;
  elsif not exists (select 1 from public.moba_houses where name = 'Wako') then
    insert into public.moba_houses (name, code) values ('Wako', 'WAK') on conflict do nothing;
  end if;
end;
$$;

update public.members set house = 'Wako' where house = 'Waako';
update public.member_profile_change_requests set current_house = 'Wako' where current_house = 'Waako';
update public.member_profile_change_requests set requested_house = 'Wako' where requested_house = 'Waako';

-- Leadership cards that list houses (live and draft copies).
update public.site_content c
set live = case when c.live->'houses' ? 'Waako' then
      jsonb_set(c.live, '{houses}', (
        select coalesce(jsonb_agg(case when h = 'Waako' then to_jsonb('Wako'::text) else to_jsonb(h) end), '[]'::jsonb)
        from jsonb_array_elements_text(c.live->'houses') as house_values(h)
      ), true)
    else c.live end,
    draft = case when c.draft->'houses' ? 'Waako' then
      jsonb_set(c.draft, '{houses}', (
        select coalesce(jsonb_agg(case when h = 'Waako' then to_jsonb('Wako'::text) else to_jsonb(h) end), '[]'::jsonb)
        from jsonb_array_elements_text(c.draft->'houses') as house_values(h)
      ), true)
    else c.draft end,
    updated_at = now()
where c.kind = 'leader'
  and ((c.live->'houses' ? 'Waako') or (c.draft->'houses' ? 'Waako'));
