-- Let a signed-in, active member submit a subscription payment from their dashboard.
-- Payments are still verified by hand: this only links the submission to the member's record
-- so the treasurer does not have to match it by name, and so the member can see it is pending.

-- 1. Link an application to the member who made it.
alter table public.membership_applications
  add column if not exists member_id uuid references public.members(id) on delete set null;

create index if not exists membership_applications_member_idx
  on public.membership_applications (member_id, created_at desc);

-- 2. Only one unverified payment per member at a time (stops accidental double submissions).
create unique index if not exists membership_applications_one_open_per_member
  on public.membership_applications (member_id)
  where member_id is not null and status in ('new', 'contacted');

-- 3. The form offers "Already paid earlier", but the original check constraint did not allow it,
--    so those submissions were rejected by the database. Allow it.
alter table public.membership_applications
  drop constraint if exists membership_applications_payment_method_check;
alter table public.membership_applications
  add constraint membership_applications_payment_method_check
  check (payment_method is null or payment_method in ('MTN MoMoPay', 'Airtel Money', 'Bank transfer', 'Already paid'));

-- 4. A member may insert a row for themselves, and only when their register entry is active.
--    status stays at its default ('new'); admin_notes and status are never grantable here.
grant insert (member_id, plan_id, plan_name, amount_ugx, name, phone, email, cohort,
              payment_method, payment_reference, payment_phone)
  on public.membership_applications to authenticated;

drop policy if exists "members submit own" on public.membership_applications;
create policy "members submit own" on public.membership_applications
  for insert to authenticated
  with check (
    member_id is not null
    and exists (
      select 1 from public.members m
      where m.id = member_id and m.user_id = (select auth.uid()) and m.status = 'active'
    )
  );

-- 5. Members read their own submissions through a function that returns only safe columns.
--    A select policy would also expose admin_notes, which must stay private to staff.
create or replace function public.moba_my_payment_submissions()
returns table (
  id uuid, created_at timestamptz, status text, plan_id text, plan_name text,
  amount_ugx integer, payment_method text, payment_reference text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.created_at, a.status, a.plan_id, a.plan_name, a.amount_ugx,
         a.payment_method, a.payment_reference
  from public.membership_applications a
  join public.members m on m.id = a.member_id
  where m.user_id = (select auth.uid())
  order by a.created_at desc
  limit 10;
$$;

revoke all on function public.moba_my_payment_submissions() from public, anon;
grant execute on function public.moba_my_payment_submissions() to authenticated;
