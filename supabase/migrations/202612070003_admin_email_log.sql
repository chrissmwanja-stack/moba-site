-- MOBA site: record who emailed a member from the admin dashboard ("Reply by email").
--
-- Runs AFTER 202612070002_correct_member_number.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- The email itself is sent by the website's server function (functions/api/admin-reply.js) through Resend.
-- Before it sends anything it calls moba_start_admin_email() with the administrator's own sign-in. That call:
--   * refuses anyone who is not an administrator (so the function cannot be used to send mail by outsiders);
--   * refuses when staff have not chosen who is editing (same rule as every other staff change);
--   * writes one row here saying WHO emailed WHICH address and about WHAT.
-- Afterwards moba_finish_admin_email() marks the row sent or failed.
-- The text of the message is deliberately NOT stored here (it is personal correspondence). Every reply is also
-- copied (BCC) to the association inbox, which is the record of what was said.

create table if not exists public.admin_email_log (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  sent_by      uuid references auth.users(id) on delete set null,
  person_name  text not null,                       -- as chosen on the "Who is editing?" screen
  to_email     text not null,
  subject      text not null,
  source_table text,                                -- e.g. contact_messages, members
  source_id    text,
  status       text not null default 'pending' check (status in ('pending', 'sent', 'failed'))
);
create index if not exists admin_email_log_created_idx on public.admin_email_log (created_at desc);

alter table public.admin_email_log enable row level security;
revoke all on public.admin_email_log from anon, authenticated;
grant select on public.admin_email_log to authenticated;
drop policy if exists "admins read email log" on public.admin_email_log;
create policy "admins read email log" on public.admin_email_log
  for select to authenticated using ((select public.moba_is_admin()));
-- No insert/update/delete policies: only the two functions below write to it.

create or replace function public.moba_start_admin_email(p_to text, p_subject text, p_table text, p_record text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_to      text := btrim(coalesce(p_to, ''));
  v_subject text := btrim(coalesce(p_subject, ''));
  v_pname   text;
  v_id      uuid;
begin
  if not (select public.moba_is_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if char_length(v_to) > 254 or v_to !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address.'; end if;
  if char_length(v_subject) not between 1 and 200 then raise exception 'The subject must be 1 to 200 characters.'; end if;

  select c.person_name into v_pname from public.moba_current_editor() c;
  if v_pname is null then
    if exists (select 1 from public.moba_staff_people where active) then
      raise exception 'Choose who is editing first: open the admin page, then pick your name and enter your PIN.';
    end if;
    v_pname := 'Nobody chosen yet';
  end if;

  insert into public.admin_email_log (sent_by, person_name, to_email, subject, source_table, source_id)
  values ((select auth.uid()), v_pname, v_to, left(v_subject, 200), left(p_table, 60), left(p_record, 80))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.moba_finish_admin_email(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.moba_is_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_status not in ('sent', 'failed') then raise exception 'Invalid status.'; end if;
  update public.admin_email_log set status = p_status where id = p_id and status = 'pending';
end;
$$;

revoke all on function public.moba_start_admin_email(text, text, text, text) from public, anon;
revoke all on function public.moba_finish_admin_email(uuid, text) from public, anon;
grant execute on function public.moba_start_admin_email(text, text, text, text) to authenticated;
grant execute on function public.moba_finish_admin_email(uuid, text) to authenticated;
