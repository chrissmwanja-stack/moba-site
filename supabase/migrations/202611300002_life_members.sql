-- MOBA site: record life members.
--
-- Runs AFTER 202611300001_delete_member_with_login.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- Adds public.members.life_member. A life member never needs a subscription. Admins tick "Life member" on the
-- member's card in Admin > Member register, next to "Subscribed until". Nothing is set automatically.

alter table public.members add column if not exists life_member boolean not null default false;
comment on column public.members.life_member is 'Life member: no subscription needed. Set by an admin.';

-- Staff may tick or untick it, like paid_until. RLS still limits updates to admins.
grant update (life_member) on public.members to authenticated;
