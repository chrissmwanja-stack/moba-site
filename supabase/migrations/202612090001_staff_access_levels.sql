-- MOBA site: an access level for each person who works on the shared admin login.
--
-- Runs AFTER 202612080003_receipts.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- Everyone who works on the one shared admin login already picks their own name and PIN (Activity page > Editors).
-- This adds a level to each person:
--
--   full       everything, exactly as today (website content, store stock, the Editors list, the activity log)
--   dashboard  the admin dashboard only: approve and activate members, handle orders and the other lists, write to
--              members, send receipts. They can NOT edit the website (text, photos, news, leadership, files),
--              change store stock, add or change people, read the activity log or void receipts.
--
-- Everybody who exists today stays "full". The level belongs to the PERSON who is signed in with their PIN, not to the
-- shared login, so it is checked in the database on every change and cannot be got round from the browser.
-- At least one active person must always keep full access, so the administrator can never lock themselves out.

alter table public.moba_staff_people add column if not exists level text not null default 'full';
alter table public.moba_staff_people drop constraint if exists moba_staff_people_level_check;
alter table public.moba_staff_people add constraint moba_staff_people_level_check check (level in ('full', 'dashboard'));

-- ---------------------------------------------------------------------------
-- The level of the person who is signed in right now
-- ---------------------------------------------------------------------------
create or replace function public.moba_current_person_level()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.level
    from public.moba_edit_sessions s
    join public.moba_staff_people p on p.id = s.person_id
   where s.session_id = public.moba_session_id()
     and s.expires_at > now()
     and p.active;
$$;

-- May the person working now change the website and the things only full access may change?
--   no sign-in at all (SQL editor, migrations) ... yes, direct database work is never blocked
--   nobody has been added yet (set-up mode) ..... yes, nothing is enforced until the first person exists
--   otherwise ................................... only a chosen person with full access
create or replace function public.moba_person_may_edit_site()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then true
    when not exists (select 1 from public.moba_staff_people where active) then true
    else coalesce((select public.moba_current_person_level()) = 'full', false)
  end;
$$;

-- "Full administrator" now also means: the person using the login has full access. The shared login by itself no longer
-- opens the Editors list, the activity log, content deletion or receipt voiding to a dashboard-only person.
create or replace function public.moba_is_full_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.moba_admins a where a.user_id = (select auth.uid()))
     and (select public.moba_person_may_edit_site());
$$;

-- ---------------------------------------------------------------------------
-- Website content: no change at all by a dashboard-only person, however it is attempted
-- ---------------------------------------------------------------------------
-- A trigger (not only a policy) so the publish, unpublish, import and restore functions are covered as well.
create or replace function public.moba_guard_site_edit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not (select public.moba_person_may_edit_site()) then
    if (select public.moba_current_person_level()) is null then
      raise exception 'Choose who is editing first: open the admin page, then pick your name and enter your PIN.' using errcode = '42501';
    end if;
    raise exception 'Your access does not include editing the website.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.moba_guard_site_edit() from public, anon;

drop trigger if exists moba_guard_site_edit on public.site_content;
create trigger moba_guard_site_edit
  before insert or update or delete on public.site_content
  for each row execute function public.moba_guard_site_edit();

-- Photos and files uploaded for the website, and store stock, are website changes too.
drop policy if exists "staff upload site media" on storage.objects;
create policy "staff upload site media" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'site-media' and (select public.moba_can_edit_content()) and (select public.moba_person_may_edit_site()));
drop policy if exists "staff replace site media" on storage.objects;
create policy "staff replace site media" on storage.objects
  for update to authenticated
  using (bucket_id = 'site-media' and (select public.moba_can_edit_content()) and (select public.moba_person_may_edit_site()))
  with check (bucket_id = 'site-media' and (select public.moba_can_edit_content()) and (select public.moba_person_may_edit_site()));
drop policy if exists "staff delete site media" on storage.objects;
create policy "staff delete site media" on storage.objects
  for delete to authenticated
  using (bucket_id = 'site-media' and (select public.moba_can_edit_content()) and (select public.moba_person_may_edit_site()));

-- Direct edits of stock counts need full access. Orders still take stock and give it back on a cancellation, because
-- those run inside the order functions, which are not affected by this policy.
drop policy if exists "staff manage stock" on public.product_stock;
create policy "staff manage stock" on public.product_stock
  for all to authenticated
  using ((select public.moba_can_edit_content()) and (select public.moba_person_may_edit_site()))
  with check ((select public.moba_can_edit_content()) and (select public.moba_person_may_edit_site()));

-- ---------------------------------------------------------------------------
-- Always keep one active person with full access
-- ---------------------------------------------------------------------------
create or replace function public.moba_keep_a_full_person()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.moba_staff_people where active)
     and not exists (select 1 from public.moba_staff_people where active and level = 'full') then
    raise exception 'At least one active person must keep full access. Give someone else full access first.';
  end if;
  return null;
end;
$$;
revoke all on function public.moba_keep_a_full_person() from public, anon;

drop trigger if exists moba_keep_a_full_person on public.moba_staff_people;
create trigger moba_keep_a_full_person
  after insert or update of active, level on public.moba_staff_people
  for each row execute function public.moba_keep_a_full_person();

-- ---------------------------------------------------------------------------
-- Managing levels (full access only, like the rest of the Editors tab)
-- ---------------------------------------------------------------------------
drop function if exists public.moba_list_editors();
create function public.moba_list_editors()
returns table (person_id uuid, person_name text, active boolean, locked_until timestamptz, created_at timestamptz, level text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only people with full access can see the editors list.' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.active, p.locked_until, p.created_at, p.level
      from public.moba_staff_people p order by p.active desc, lower(p.name);
end;
$$;

-- Adds a person with a PIN (all the usual checks and the log entry) and then sets their level, in one step:
-- if anything fails, the person is not added.
create or replace function public.moba_add_staff_person(p_name text, p_pin text, p_level text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r      jsonb;
  a_id   uuid;
  a_name text;
begin
  if p_level is null or p_level not in ('full', 'dashboard') then
    return jsonb_build_object('ok', false, 'message', 'Choose what this person can do.');
  end if;
  r := public.moba_add_editor(p_name, p_pin);
  if coalesce((r ->> 'ok')::boolean, false) and p_level <> 'full' then
    update public.moba_staff_people set level = p_level where id = (r ->> 'person_id')::uuid;
    select c.person_id, c.person_name into a_id, a_name from public.moba_current_editor() c;
    insert into public.moba_audit_log (auth_user, person_id, person_name, action, summary)
    values ((select auth.uid()), a_id, coalesce(a_name, 'Set-up'), 'EDITOR ACCESS',
            btrim(p_name) || ': dashboard only (no website editing)');
  end if;
  return r;
end;
$$;

create or replace function public.moba_set_editor_level(p_person uuid, p_level text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a_id      uuid;
  a_name    text;
  t_name    text;
  old_level text;
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only people with full access can change what others can do.' using errcode = '42501';
  end if;
  if p_level is null or p_level not in ('full', 'dashboard') then
    return jsonb_build_object('ok', false, 'message', 'Choose what this person can do.');
  end if;
  select c.person_id, c.person_name into a_id, a_name from public.moba_current_editor() c;
  if a_id is null then
    return jsonb_build_object('ok', false, 'message', 'Choose who is editing first.');
  end if;
  select p.name, p.level into t_name, old_level from public.moba_staff_people p where p.id = p_person;
  if t_name is null then
    return jsonb_build_object('ok', false, 'message', 'That person was not found.');
  end if;
  if old_level = p_level then
    return jsonb_build_object('ok', true);
  end if;

  update public.moba_staff_people set level = p_level where id = p_person;   -- the trigger keeps one full person

  insert into public.moba_audit_log (auth_user, person_id, person_name, action, summary)
  values ((select auth.uid()), a_id, a_name, 'EDITOR ACCESS',
          t_name || ': ' || case when p_level = 'full' then 'full access' else 'dashboard only (no website editing)' end);
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.moba_current_person_level()                from public, anon;
revoke all on function public.moba_person_may_edit_site()                from public, anon;
revoke all on function public.moba_is_full_admin()                       from public, anon;
revoke all on function public.moba_list_editors()                        from public, anon;
revoke all on function public.moba_add_staff_person(text, text, text)    from public, anon;
revoke all on function public.moba_set_editor_level(uuid, text)          from public, anon;
grant execute on function public.moba_current_person_level()             to authenticated;
grant execute on function public.moba_person_may_edit_site()             to authenticated;
grant execute on function public.moba_is_full_admin()                    to authenticated;
grant execute on function public.moba_list_editors()                     to authenticated;
grant execute on function public.moba_add_staff_person(text, text, text) to authenticated;
grant execute on function public.moba_set_editor_level(uuid, text)       to authenticated;

-- ---------------------------------------------------------------------------
-- Tidy-up: an earlier read-only "viewer" design was never part of the site. If it was ever run by mistake, remove it
-- and put the role check back as it was. Nothing happens if it was not run.
-- ---------------------------------------------------------------------------
drop function if exists public.moba_my_viewer();
drop function if exists public.moba_viewer_rows(text);
drop function if exists public.moba_viewer_counts();
drop function if exists public.moba_list_viewers();
drop function if exists public.moba_add_viewer(text, text, text[], boolean);
drop function if exists public.moba_update_viewer(uuid, text[], boolean, boolean);

create or replace function public.moba_admin_role()
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.moba_admins    a where a.user_id = (select auth.uid())) then 'admin'
    when exists (select 1 from public.moba_editors   e where e.user_id = (select auth.uid())) then 'editor'
    when exists (select 1 from public.moba_approvers p where p.user_id = (select auth.uid()) and p.active) then 'approver'
  end;
$$;
revoke all on function public.moba_admin_role() from public, anon;
grant execute on function public.moba_admin_role() to authenticated;

drop table if exists public.moba_viewers;
