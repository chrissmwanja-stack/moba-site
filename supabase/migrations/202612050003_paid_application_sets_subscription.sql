-- When the treasurer marks a member-linked payment "paid", update the member's subscription automatically.
--   Annual plan: "Subscribed until" becomes 31 December of the membership year the member paid for
--                (never moved earlier than a date the member already has).
--   Life plan:   the member is ticked as a Life member.
-- Only applications linked to a member account (member_id, from the dashboard) are applied. Applications from the
-- public Membership form are not linked, so the treasurer still sets those by hand.
-- Moving a payment back out of "paid" does not undo the subscription: correct the member's card by hand.

create or replace function public.moba_apply_paid_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.plan_id = 'life' or new.plan_name ~* 'life' then
    update public.members set life_member = true where id = new.member_id;
  elsif new.covers_year is not null then
    update public.members
       set paid_until = greatest(
             coalesce(paid_until, make_date(new.covers_year, 12, 31)),
             make_date(new.covers_year, 12, 31))
     where id = new.member_id;
  end if;
  return new;
end;
$$;

revoke all on function public.moba_apply_paid_application() from public, anon, authenticated;

drop trigger if exists moba_apply_paid_application on public.membership_applications;
create trigger moba_apply_paid_application
  after update of status on public.membership_applications
  for each row
  when (new.status = 'paid' and old.status is distinct from 'paid' and new.member_id is not null)
  execute function public.moba_apply_paid_application();
