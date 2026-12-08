-- MOBA site: e-receipts.
--
-- Runs AFTER 202612080002_dashboard_approvers.sql. Run it in the Supabase SQL Editor. Safe to run twice.
--
-- A receipt is issued automatically, by the database, at the moment an administrator confirms the money:
--   * Store order      -> when the order's status is set to "delivered"
--   * Membership       -> when the application's status is set to "paid"   (annual or life subscription)
--   * Funeral cover    -> when the enrolment's status is set to "paid"
-- Setting the same status again never issues a second receipt. Receipts are never edited or deleted: a wrong receipt
-- is VOIDED (moba_void_receipt), and moving the record's status away and back issues a corrected one.
--
-- Numbers look like RCT-2026-0001 and restart at 0001 every calendar year (Uganda time). Numbering is gap-free: the
-- counter is part of the same transaction as the receipt.
--
-- The email is sent afterwards by the website's server function (functions/api/send-receipt.js), which uses the
-- administrator's own sign-in. Whether it went out is recorded on the receipt (emailed_at / email_status).

-- ---------------------------------------------------------------------------
-- 1. Two amounts staff must be able to record
-- ---------------------------------------------------------------------------
-- Store orders: the delivery fee is quoted by phone and paid on delivery, so staff add it when they deliver.
alter table public.orders add column if not exists delivery_fee_ugx integer;
alter table public.orders drop constraint if exists orders_delivery_fee_check;
alter table public.orders add constraint orders_delivery_fee_check
  check (delivery_fee_ugx is null or delivery_fee_ugx between 0 and 10000000);

-- Funeral cover: no amount was ever stored (the secretary confirms it), but a receipt must say what was received.
alter table public.funeral_enrolments add column if not exists amount_ugx integer;
alter table public.funeral_enrolments drop constraint if exists funeral_enrolments_amount_check;
alter table public.funeral_enrolments add constraint funeral_enrolments_amount_check
  check (amount_ugx is null or amount_ugx between 1 and 100000000);

-- Staff may set these two columns (the existing policies already limit updates to staff). Visitors cannot.
grant update (delivery_fee_ugx) on public.orders to authenticated;
grant update (amount_ugx) on public.funeral_enrolments to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.receipt_counters (
  year     integer primary key,
  last_seq integer not null default 0
);
alter table public.receipt_counters enable row level security;
revoke all on public.receipt_counters from anon, authenticated;
-- No policies: only the SECURITY DEFINER functions below touch it.

create table if not exists public.receipts (
  id             uuid primary key default gen_random_uuid(),
  receipt_no     text not null unique,
  year           integer not null,
  seq            integer not null,
  kind           text not null check (kind in ('store_order', 'membership', 'funeral_cover')),
  source_table   text not null check (source_table in ('orders', 'membership_applications', 'funeral_enrolments')),
  source_id      uuid not null,                 -- deliberately NOT a foreign key: a receipt outlives a deleted submission
  member_id      uuid references public.members(id) on delete set null,
  payer_name     text not null,
  payer_email    text,
  payer_phone    text,
  reference      text,                          -- the order reference, or the plan and year
  description    text not null,
  line_items     jsonb not null check (jsonb_typeof(line_items) = 'array'),   -- [{ label, qty, unit_ugx }]
  amount_ugx     integer not null check (amount_ugx >= 0),
  payment_method text,
  payment_ref    text,
  issued_at      timestamptz not null default now(),
  issued_by      text not null,
  emailed_at     timestamptz,
  email_status   text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'no_email')),
  voided_at      timestamptz,
  void_reason    text check (void_reason is null or char_length(void_reason) <= 300),
  unique (year, seq)
);
create unique index if not exists receipts_one_active_per_source
  on public.receipts (source_table, source_id) where voided_at is null;
create index if not exists receipts_member_idx on public.receipts (member_id, issued_at desc);
create index if not exists receipts_issued_idx on public.receipts (issued_at desc);

alter table public.receipts enable row level security;
revoke all on public.receipts from anon, authenticated;
grant select on public.receipts to authenticated;
drop policy if exists "admins read receipts" on public.receipts;
create policy "admins read receipts" on public.receipts
  for select to authenticated using ((select public.moba_is_admin()));
-- Members never read this table directly (it holds who issued it and the email status): they use
-- moba_my_receipts() and moba_get_receipt() below, which return only safe columns. No insert/update/delete policies.

-- ---------------------------------------------------------------------------
-- 3. Issuing (internal: no client can call this)
-- ---------------------------------------------------------------------------
create or replace function public.moba_issue_receipt(
  p_kind text, p_source_table text, p_source_id uuid, p_member_id uuid,
  p_payer_name text, p_payer_email text, p_payer_phone text, p_reference text,
  p_description text, p_lines jsonb, p_amount integer, p_method text, p_payment_ref text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_year   integer := extract(year from (now() at time zone 'Africa/Kampala'))::integer;
  v_seq    integer;
  v_member uuid := p_member_id;
  v_email  text := nullif(btrim(coalesce(p_payer_email, '')), '');
  v_by     text;
  v_id     uuid;
begin
  -- One active receipt per record. Checked first so a repeat does not use up a number.
  if exists (select 1 from public.receipts r
              where r.source_table = p_source_table and r.source_id = p_source_id and r.voided_at is null) then
    return null;
  end if;

  -- A member sees the receipt under "My receipts" when the payer's email matches their register entry.
  if v_member is null and v_email is not null then
    select m.id into v_member from public.members m where lower(m.email) = lower(v_email) limit 1;
  end if;

  select c.person_name into v_by from public.moba_current_editor() c limit 1;

  insert into public.receipt_counters as rc (year, last_seq) values (v_year, 1)
  on conflict (year) do update set last_seq = rc.last_seq + 1
  returning rc.last_seq into v_seq;

  insert into public.receipts (receipt_no, year, seq, kind, source_table, source_id, member_id,
                               payer_name, payer_email, payer_phone, reference, description, line_items,
                               amount_ugx, payment_method, payment_ref, issued_by, email_status)
  values ('RCT-' || v_year || '-' || lpad(v_seq::text, 4, '0'), v_year, v_seq, p_kind, p_source_table, p_source_id, v_member,
          btrim(p_payer_name), v_email, nullif(btrim(coalesce(p_payer_phone, '')), ''), p_reference, p_description, p_lines,
          p_amount, nullif(btrim(coalesce(p_method, '')), ''), nullif(btrim(coalesce(p_payment_ref, '')), ''),
          coalesce(v_by, 'Administrator'), case when v_email is null then 'no_email' else 'pending' end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.moba_issue_receipt(text, text, uuid, uuid, text, text, text, text, text, jsonb, integer, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Triggers: the status change that confirms the money issues the receipt
-- ---------------------------------------------------------------------------
-- Store order delivered. Receipt lines are the items plus the delivery fee staff recorded (if any).
create or replace function public.moba_receipt_on_order_delivered()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_lines jsonb;
  v_fee   integer := coalesce(new.delivery_fee_ugx, 0);
  v_total integer;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'label',    coalesce(nullif(btrim(t.i->>'name'), ''), 'Item'),
           'qty',      greatest(coalesce(round(nullif(t.i->>'qty', '')::numeric), 1), 1)::integer,
           'unit_ugx', coalesce(round(nullif(t.i->>'price', '')::numeric), 0)::integer) order by t.ord), '[]'::jsonb)
    into v_lines
    from jsonb_array_elements(new.items) with ordinality as t(i, ord);

  if v_fee > 0 then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('label', 'Delivery fee', 'qty', 1, 'unit_ugx', v_fee));
  end if;

  select coalesce(sum((l->>'qty')::integer * (l->>'unit_ugx')::integer), 0)::integer
    into v_total from jsonb_array_elements(v_lines) l;

  perform public.moba_issue_receipt(
    'store_order', 'orders', new.id, null,
    new.name, new.email, new.phone, new.ref,
    'MOBA Store order ' || new.ref, v_lines, v_total,
    case when new.payment_option = 'merchant_code' then coalesce(new.payment_method, 'Mobile money') else 'Payment on delivery' end,
    case when new.payment_option = 'merchant_code' then new.payment_reference end);
  return new;
end;
$$;
revoke all on function public.moba_receipt_on_order_delivered() from public, anon, authenticated;
drop trigger if exists moba_receipt_on_order_delivered on public.orders;
create trigger moba_receipt_on_order_delivered
  after update of status on public.orders
  for each row
  when (new.status = 'delivered' and old.status is distinct from 'delivered')
  execute function public.moba_receipt_on_order_delivered();

-- Membership payment confirmed (annual or life subscription).
create or replace function public.moba_receipt_on_membership_paid()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_what text := new.plan_name || case when new.covers_year is not null then ' ' || new.covers_year else '' end;
begin
  perform public.moba_issue_receipt(
    'membership', 'membership_applications', new.id, new.member_id,
    new.name, new.email, new.phone, v_what,
    'MOBA membership subscription: ' || v_what,
    jsonb_build_array(jsonb_build_object('label', 'Membership subscription: ' || v_what, 'qty', 1, 'unit_ugx', new.amount_ugx)),
    new.amount_ugx,
    case when new.payment_method = 'Already paid' then null else new.payment_method end,
    new.payment_reference);
  return new;
end;
$$;
revoke all on function public.moba_receipt_on_membership_paid() from public, anon, authenticated;
drop trigger if exists moba_receipt_on_membership_paid on public.membership_applications;
create trigger moba_receipt_on_membership_paid
  after update of status on public.membership_applications
  for each row
  when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function public.moba_receipt_on_membership_paid();

-- Funeral cover payment confirmed. The amount must be recorded first; the status change is refused without it.
create or replace function public.moba_receipt_on_funeral_paid()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.amount_ugx is null or new.amount_ugx <= 0 then
    raise exception 'Enter the amount received (UGX) on this funeral cover card before marking it paid.';
  end if;
  perform public.moba_issue_receipt(
    'funeral_cover', 'funeral_enrolments', new.id, null,
    new.name, new.email, new.phone, 'Funeral cover',
    'MOBA Group Last Expense Insurance: funeral cover contribution',
    jsonb_build_array(jsonb_build_object('label', 'Funeral cover contribution', 'qty', 1, 'unit_ugx', new.amount_ugx)),
    new.amount_ugx, new.payment_method, new.payment_reference);
  return new;
end;
$$;
revoke all on function public.moba_receipt_on_funeral_paid() from public, anon, authenticated;
drop trigger if exists moba_receipt_on_funeral_paid on public.funeral_enrolments;
create trigger moba_receipt_on_funeral_paid
  after update of status on public.funeral_enrolments
  for each row
  when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function public.moba_receipt_on_funeral_paid();

-- ---------------------------------------------------------------------------
-- 5. Reading, emailing and voiding
-- ---------------------------------------------------------------------------
-- One receipt for the print page: an administrator can read any, a member only their own (and never a voided one).
create or replace function public.moba_get_receipt(p_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'id', r.id, 'receipt_no', r.receipt_no, 'kind', r.kind, 'issued_at', r.issued_at,
           'payer_name', r.payer_name, 'payer_email', r.payer_email, 'payer_phone', r.payer_phone,
           'reference', r.reference, 'description', r.description, 'line_items', r.line_items,
           'amount_ugx', r.amount_ugx, 'payment_method', r.payment_method, 'payment_ref', r.payment_ref,
           'voided_at', r.voided_at, 'void_reason', r.void_reason)
    from public.receipts r
   where r.id = p_id
     and ((select public.moba_is_admin())
          or (r.voided_at is null and exists (select 1 from public.members m
                                              where m.id = r.member_id and m.user_id = (select auth.uid()))));
$$;
revoke all on function public.moba_get_receipt(uuid) from public, anon;
grant execute on function public.moba_get_receipt(uuid) to authenticated;

-- The member's own receipts, newest first.
create or replace function public.moba_my_receipts()
returns table (id uuid, receipt_no text, kind text, description text, amount_ugx integer, issued_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.receipt_no, r.kind, r.description, r.amount_ugx, r.issued_at
    from public.receipts r
    join public.members m on m.id = r.member_id
   where m.user_id = (select auth.uid()) and r.voided_at is null
   order by r.issued_at desc
   limit 50;
$$;
revoke all on function public.moba_my_receipts() from public, anon;
grant execute on function public.moba_my_receipts() to authenticated;

-- Marks whether the email went out. Administrators only.
create or replace function public.moba_finish_receipt_email(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.moba_is_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if p_status not in ('sent', 'failed') then raise exception 'Invalid status.'; end if;
  update public.receipts
     set email_status = p_status,
         emailed_at = case when p_status = 'sent' then now() else emailed_at end
   where id = p_id and voided_at is null and payer_email is not null;
end;
$$;
revoke all on function public.moba_finish_receipt_email(uuid, text) from public, anon;
grant execute on function public.moba_finish_receipt_email(uuid, text) to authenticated;

-- Voiding is for the full administrator only (an approver can issue and email receipts, not cancel them).
create or replace function public.moba_void_receipt(p_id uuid, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not (select public.moba_is_full_admin()) then raise exception 'Not authorised.' using errcode = '42501'; end if;
  if char_length(v_reason) not between 3 and 300 then raise exception 'Give a reason of 3 to 300 characters.'; end if;
  update public.receipts set voided_at = now(), void_reason = v_reason where id = p_id and voided_at is null;
  if not found then raise exception 'That receipt was not found or is already void.'; end if;
end;
$$;
revoke all on function public.moba_void_receipt(uuid, text) from public, anon;
grant execute on function public.moba_void_receipt(uuid, text) to authenticated;