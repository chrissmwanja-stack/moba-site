-- MOBA site: "approver" role, for people who help run the admin dashboard while the administrator is away.
--
-- Runs AFTER 202612080001_mps_members.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- An approver can
--   * open /admin and work in every tab: Member register, Store orders, Membership, Funeral cover,
--     Member details, Profile requests, Messages, Contributions (read, approve, change status, edit member details,
--     add private notes, reply by email, delete a member);
--   * nothing else.
-- An approver can NOT
--   * edit, publish or take down website content (/admin/content) or change store stock (/admin/stock);
--   * open or read the activity log, or add, disable or reset editors, or restore earlier versions;
--   * delete website content.
-- Everything an approver changes is still written to the activity log under their own name, so only the
-- administrator can see what they did. They sign in with their OWN account, so there is no shared login and no PIN.
--
-- How it works
--   moba_is_full_admin()  true only for the people in moba_admins (the old meaning of moba_is_admin()).
--   moba_is_approver()    true for an active person in moba_approvers.
--   moba_is_admin()       now means "may use the admin dashboard": full admin OR approver. Every dashboard rule already
--                         calls this, so none of them needed rewriting. The few rules that must stay administrator-only
--                         (activity log, editors list, restore, deleting site content) are switched to
--                         moba_is_full_admin() below.
--   moba_can_edit_content() is NOT changed, so approvers cannot touch website content or stock.

create table if not exists public.moba_approvers (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 2 and 60),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.moba_approvers enable row level security;
revoke all on public.moba_approvers from anon, authenticated;
-- No client policies: only the SECURITY DEFINER checks below read this table.

-- An approver is staff, not a member awaiting approval (same rule as admins and editors).
drop trigger if exists moba_approver_is_not_member on public.moba_approvers;
create trigger moba_approver_is_not_member
  after insert on public.moba_approvers
  for each row execute function public.moba_drop_staff_member_row();

create or replace function public.moba_is_full_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moba_admins a where a.user_id = (select auth.uid()));
$$;

create or replace function public.moba_is_approver()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moba_approvers p where p.user_id = (select auth.uid()) and p.active);
$$;

create or replace function public.moba_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.moba_admins a where a.user_id = (select auth.uid()))
      or exists (select 1 from public.moba_approvers p where p.user_id = (select auth.uid()) and p.active);
$$;

create or replace function public.moba_admin_role()
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.moba_admins    a where a.user_id = (select auth.uid())) then 'admin'
    when exists (select 1 from public.moba_editors   e where e.user_id = (select auth.uid())) then 'editor'
    when exists (select 1 from public.moba_approvers p where p.user_id = (select auth.uid()) and p.active) then 'approver'
  end;
$$;

-- "Who is acting?" For an approver it is simply their own name, so the activity log and the email log know who
-- they are without the shared-login name and PIN step. Everyone else is unchanged.
create or replace function public.moba_current_editor()
returns table (person_id uuid, person_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name
    from public.moba_edit_sessions s
    join public.moba_staff_people p on p.id = s.person_id
   where s.session_id = public.moba_session_id()
     and s.expires_at > now()
     and p.active
  union all
  select a.user_id, a.name
    from public.moba_approvers a
   where a.user_id = (select auth.uid()) and a.active;
$$;

-- ---------------------------------------------------------------------------
-- Rules that stay administrator-only
-- ---------------------------------------------------------------------------
drop policy if exists "admins read audit log" on public.moba_audit_log;
create policy "admins read audit log" on public.moba_audit_log
  for select to authenticated using ((select public.moba_is_full_admin()));

drop policy if exists "staff delete content" on public.site_content;
create policy "staff delete content" on public.site_content
  for delete to authenticated
  using ((select public.moba_is_full_admin()) or ((select public.moba_can_edit_content()) and live is null));

-- Editors list, PIN resets and restoring earlier versions: administrator only.
create or replace function public.moba_list_editors()
returns table (person_id uuid, person_name text, active boolean, locked_until timestamptz, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only administrators can see the editors list.' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.active, p.locked_until, p.created_at
      from public.moba_staff_people p order by p.active desc, lower(p.name);
end;
$$;

create or replace function public.moba_add_editor(p_name text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a_id   uuid;
  a_name text;
  new_id uuid;
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only administrators can add editors.' using errcode = '42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) < 2 then
    return jsonb_build_object('ok', false, 'message', 'Enter the editor''s name.');
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6,12}$' then
    return jsonb_build_object('ok', false, 'message', 'The PIN must be 6 to 12 digits.');
  end if;
  select c.person_id, c.person_name into a_id, a_name from public.moba_current_editor() c;
  if a_id is null and exists (select 1 from public.moba_staff_people where active) then
    return jsonb_build_object('ok', false, 'message', 'Choose who is editing first, then add the editor.');
  end if;

  insert into public.moba_staff_people (name, pin_hash)
  values (btrim(p_name), extensions.crypt(p_pin, extensions.gen_salt('bf')))
  returning id into new_id;

  insert into public.moba_audit_log (auth_user, person_id, person_name, action, summary)
  values ((select auth.uid()), a_id, coalesce(a_name, 'Set-up'), 'EDITOR ADDED', 'Added editor: ' || btrim(p_name));
  return jsonb_build_object('ok', true, 'person_id', new_id);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'message', 'There is already an editor with that name.');
end;
$$;

create or replace function public.moba_set_editor_active(p_person uuid, p_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a_id   uuid;
  a_name text;
  t_name text;
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only administrators can change editors.' using errcode = '42501';
  end if;
  select c.person_id, c.person_name into a_id, a_name from public.moba_current_editor() c;
  if a_id is null then
    return jsonb_build_object('ok', false, 'message', 'Choose who is editing first.');
  end if;
  select name into t_name from public.moba_staff_people where id = p_person;
  if t_name is null then
    return jsonb_build_object('ok', false, 'message', 'That editor was not found.');
  end if;
  if not p_active and not exists (select 1 from public.moba_staff_people where active and id <> p_person) then
    return jsonb_build_object('ok', false, 'message', 'At least one editor must stay active.');
  end if;
  update public.moba_staff_people set active = p_active, failed_attempts = 0, locked_until = null where id = p_person;
  if not p_active then
    delete from public.moba_edit_sessions where person_id = p_person;
  end if;
  insert into public.moba_audit_log (auth_user, person_id, person_name, action, summary)
  values ((select auth.uid()), a_id, a_name,
          case when p_active then 'EDITOR ENABLED' else 'EDITOR DISABLED' end,
          (case when p_active then 'Re-enabled editor: ' else 'Disabled editor: ' end) || t_name);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.moba_reset_editor_pin(p_person uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a_id   uuid;
  a_name text;
  t_name text;
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only administrators can reset a PIN.' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6,12}$' then
    return jsonb_build_object('ok', false, 'message', 'The PIN must be 6 to 12 digits.');
  end if;
  select c.person_id, c.person_name into a_id, a_name from public.moba_current_editor() c;
  if a_id is null then
    return jsonb_build_object('ok', false, 'message', 'Choose who is editing first.');
  end if;
  update public.moba_staff_people
     set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), failed_attempts = 0, locked_until = null
   where id = p_person returning name into t_name;
  if t_name is null then
    return jsonb_build_object('ok', false, 'message', 'That editor was not found.');
  end if;
  delete from public.moba_edit_sessions where person_id = p_person and person_id <> a_id;
  insert into public.moba_audit_log (auth_user, person_id, person_name, action, summary)
  values ((select auth.uid()), a_id, a_name, 'PIN RESET', 'Set a new PIN for ' || t_name);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.moba_restore_content_version(p_log_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  l       public.moba_audit_log%rowtype;
  v_draft jsonb;
begin
  if not (select public.moba_is_full_admin()) then
    raise exception 'Only administrators can restore earlier versions.' using errcode = '42501';
  end if;
  select * into l from public.moba_audit_log where id = p_log_id and table_name = 'site_content';
  if not found or l.old_data is null then
    return jsonb_build_object('ok', false, 'message', 'There is no earlier version to restore for this entry.');
  end if;

  if l.action = 'DELETE' then
    v_draft := coalesce(nullif(l.old_data -> 'draft', 'null'::jsonb), nullif(l.old_data -> 'live', 'null'::jsonb));
    if v_draft is null or jsonb_typeof(v_draft) <> 'object' then
      return jsonb_build_object('ok', false, 'message', 'This deleted item had no content to restore.');
    end if;
    if exists (select 1 from public.site_content where id = (l.old_data ->> 'id')::uuid) then
      return jsonb_build_object('ok', false, 'message', 'This item already exists again.');
    end if;
    insert into public.site_content (id, kind, key, position, draft)
    values ((l.old_data ->> 'id')::uuid, l.old_data ->> 'kind', l.old_data ->> 'key',
            nullif(l.old_data ->> 'position', '')::integer, v_draft);
    return jsonb_build_object('ok', true, 'message', 'Restored as a draft. Open it, check it, then publish.');
  end if;

  -- After a publish, the version worth bringing back is what was live BEFORE it.
  v_draft := case when l.action = 'PUBLISH' then nullif(l.old_data -> 'live', 'null'::jsonb)
                  else coalesce(nullif(l.old_data -> 'draft', 'null'::jsonb), nullif(l.old_data -> 'live', 'null'::jsonb)) end;
  if v_draft is null or jsonb_typeof(v_draft) <> 'object' then
    return jsonb_build_object('ok', false, 'message', 'There is no earlier version to restore for this entry.');
  end if;
  update public.site_content set draft = v_draft where id = l.record_id::uuid;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'That item no longer exists. Restore the entry where it was deleted instead.');
  end if;
  return jsonb_build_object('ok', true, 'message', 'Restored as a draft. Open it, check it, then publish.');
end;
$$;

-- The activity log trigger now also records approvers (under their own name).
create or replace function public.moba_audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mode    text := coalesce(tg_argv[0], 'fields');
  v_uid     uuid := (select auth.uid());
  v_role    text := (select auth.jwt() ->> 'role');
  v_old     jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new     jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row     jsonb := coalesce(v_new, v_old);
  v_pid     uuid;
  v_pname   text;
  v_action  text := tg_op;
  v_changed text[];
  v_summary text;
  v_label   text;
begin
  -- Visitors submitting forms are not staff actions.
  if v_role = 'anon' then return null; end if;

  if v_uid is null then
    -- No sign-in at all: a change made straight in the database (SQL editor, a migration, a cascade).
    -- New rows created that way (for example sign-up copying a member row) are not worth logging.
    if tg_op = 'INSERT' then return null; end if;
    v_pname := 'Database (direct)';
  elsif not ((select public.moba_can_edit_content()) or (select public.moba_is_approver())) then
    return null;                      -- a member acting on their own data
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(k order by k) into v_changed
      from jsonb_object_keys(v_new) as k
     where k not in ('updated_at', 'updated_by') and (v_old -> k) is distinct from (v_new -> k);
    if v_changed is null then return null; end if;   -- nothing really changed
  end if;

  if v_uid is not null then
    select c.person_id, c.person_name into v_pid, v_pname from public.moba_current_editor() c;
    if v_pname is null then
      if exists (select 1 from public.moba_staff_people where active) then
        raise exception 'Choose who is editing first: open the admin page, then pick your name and enter your PIN.'
          using errcode = '42501';
      end if;
      v_pname := 'Nobody chosen yet';
    end if;
  end if;

  v_label := coalesce(nullif(coalesce(
      v_row -> 'draft' ->> 'title', v_row -> 'live' ->> 'title',
      v_row -> 'draft' ->> 'name',  v_row -> 'live' ->> 'name',
      v_row -> 'draft' ->> 'caption', v_row -> 'live' ->> 'caption', v_row ->> 'key'), ''), v_row ->> 'id');

  if tg_table_name = 'site_content' then
    if tg_op = 'UPDATE' then
      if (v_old -> 'live') is distinct from (v_new -> 'live') then
        v_action := case when v_new ->> 'live' is null then 'UNPUBLISH' else 'PUBLISH' end;
      elsif (v_old -> 'draft') is distinct from (v_new -> 'draft') then
        v_action := case when v_new ->> 'draft' is null then 'DISCARD DRAFT' else 'EDIT DRAFT' end;
      elsif (v_old -> 'position') is distinct from (v_new -> 'position') then
        v_action := 'REORDER';
      end if;
    end if;
    v_summary := (v_row ->> 'kind') || ': ' || coalesce(v_label, '(untitled)');
  else
    v_summary := tg_table_name || ' ' || coalesce(v_row ->> 'id', v_row ->> 'request_id', v_row ->> 'member_id', v_row ->> 'user_id', '');
    if tg_op = 'UPDATE' and (v_old ->> 'status') is distinct from (v_new ->> 'status') then
      v_action := 'STATUS';
      v_summary := v_summary || ': ' || coalesce(v_old ->> 'status', '?') || ' → ' || coalesce(v_new ->> 'status', '?');
    end if;
  end if;

  insert into public.moba_audit_log
    (auth_user, person_id, person_name, action, table_name, record_id, summary, changed_fields, old_data, new_data)
  values
    (v_uid, v_pid, v_pname, v_action, tg_table_name,
     coalesce(v_row ->> 'id', v_row ->> 'request_id', v_row ->> 'member_id', v_row ->> 'user_id'),
     v_summary, v_changed,
     case when v_mode = 'full' then v_old end,
     case when v_mode = 'full' then v_new end);
  return null;
end;
$$;

-- Deleting a member: approvers may do it, but never to staff accounts.
create or replace function public.moba_delete_member(p_member_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.members;
begin
  if not (select public.moba_is_admin()) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  select * into m from public.members where id = p_member_id for update;
  if not found then
    raise exception 'Member not found';
  end if;

  if m.user_id = (select auth.uid()) then
    raise exception 'You cannot delete your own account here.';
  end if;
  if exists (select 1 from public.moba_admins a where a.user_id = m.user_id)
     or exists (select 1 from public.moba_editors e where e.user_id = m.user_id)
     or exists (select 1 from public.moba_approvers p where p.user_id = m.user_id) then
    raise exception 'This account is staff (admin, editor or approver). Remove their staff access first.';
  end if;

  delete from auth.users where id = m.user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.moba_is_full_admin() from public, anon;
revoke all on function public.moba_is_approver()   from public, anon;
revoke all on function public.moba_is_admin()      from public, anon;
revoke all on function public.moba_admin_role()    from public, anon;
grant execute on function public.moba_is_full_admin() to authenticated;
grant execute on function public.moba_is_approver()   to authenticated;
grant execute on function public.moba_is_admin()      to authenticated;
grant execute on function public.moba_admin_role()    to authenticated;
revoke all on function public.moba_delete_member(uuid) from public, anon;
grant execute on function public.moba_delete_member(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- To add an approver (do this by hand, like editors)
-- ---------------------------------------------------------------------------
-- 1. They need a login. Either they already have a MOBA member login, or create one under Authentication > Users.
-- 2. Run, with their email and the name to show in the activity log:
--
--   insert into public.moba_approvers (user_id, name)
--   select id, 'Full Name' from auth.users where email = 'person@example.com';
--
-- To switch someone off without deleting them:  update public.moba_approvers set active = false where name = 'Full Name';
