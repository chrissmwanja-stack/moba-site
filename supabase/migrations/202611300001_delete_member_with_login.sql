-- MOBA site: deleting a member also removes their login, so they can register again from scratch.
--
-- Runs AFTER 202611270001_store_direct_payment.sql. Run it in the Supabase SQL Editor. It is safe to run twice.
--
-- The problem: the Member register "Delete" button only removed the row in public.members. The person's login
-- (auth.users) stayed behind, so they could not sign up again with the same email, and signing in gave them
-- an account with no register entry.
--
-- The fix: moba_delete_member() removes the login. public.members, member_profiles, profile change requests and
-- member contributions all reference auth.users with "on delete cascade", so they go with it. Store orders,
-- membership applications, funeral cover and "Update your details" submissions are kept (they are keyed by
-- email or are separate records). The audit trail still records the deletion of the register row.
--
-- Admins only. It refuses to delete your own account, or an account that is an admin or editor.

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
     or exists (select 1 from public.moba_editors e where e.user_id = m.user_id) then
    raise exception 'This account is staff (admin or editor). Remove their staff access first.';
  end if;

  delete from auth.users where id = m.user_id;
end;
$$;

revoke all on function public.moba_delete_member(uuid) from public, anon;
grant execute on function public.moba_delete_member(uuid) to authenticated;
