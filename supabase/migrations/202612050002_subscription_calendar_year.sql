-- Annual membership runs from 1 January to 31 December. Record which year each payment is for,
-- so the treasurer knows what "Subscribed until" to set (31 December of that year).

alter table public.membership_applications
  add column if not exists covers_year smallint;

alter table public.membership_applications
  drop constraint if exists membership_applications_covers_year_check;
alter table public.membership_applications
  add constraint membership_applications_covers_year_check
  check (covers_year is null or covers_year between 2020 and 2100);

-- Members may set the year on their own submission (same insert policy as the other columns).
grant insert (covers_year) on public.membership_applications to authenticated;

-- Return the year too, and show the member their last 50 submissions for the payment history.
-- The return type changes, so the function has to be dropped and created again.
drop function if exists public.moba_my_payment_submissions();
create function public.moba_my_payment_submissions()
returns table (
  id uuid, created_at timestamptz, status text, plan_id text, plan_name text,
  covers_year smallint, amount_ugx integer, payment_method text, payment_reference text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.created_at, a.status, a.plan_id, a.plan_name, a.covers_year, a.amount_ugx,
         a.payment_method, a.payment_reference
  from public.membership_applications a
  join public.members m on m.id = a.member_id
  where m.user_id = (select auth.uid())
  order by a.created_at desc
  limit 50;
$$;

revoke all on function public.moba_my_payment_submissions() from public, anon;
grant execute on function public.moba_my_payment_submissions() to authenticated;
