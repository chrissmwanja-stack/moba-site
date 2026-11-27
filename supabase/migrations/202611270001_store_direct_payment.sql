-- Store: let customers pay MOBA directly now (MTN MoMoPay / Airtel Pay merchant code) instead of on delivery.
-- Payment stays manual: staff verify the transaction reference against the merchant account, then confirm the order.
-- Safe to run more than once. Existing orders become 'on_delivery'.

alter table public.orders
  add column if not exists payment_option text not null default 'on_delivery',
  add column if not exists payment_method text,
  add column if not exists payment_reference text,
  add column if not exists payment_phone text;

alter table public.orders drop constraint if exists orders_payment_option_check;
alter table public.orders
  add constraint orders_payment_option_check
  check (payment_option in ('on_delivery', 'merchant_code'));

alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method is null or payment_method in ('MTN MoMoPay', 'Airtel Money'));

-- A merchant-code order must say how it was paid and carry the transaction reference; text stays short.
alter table public.orders drop constraint if exists orders_merchant_payment_check;
alter table public.orders
  add constraint orders_merchant_payment_check
  check (
    (payment_option = 'on_delivery' and payment_method is null and payment_reference is null)
    or (payment_option = 'merchant_code' and payment_method is not null
        and payment_reference is not null and char_length(btrim(payment_reference)) between 3 and 100)
  );

alter table public.orders drop constraint if exists orders_payment_phone_len;
alter table public.orders
  add constraint orders_payment_phone_len
  check (payment_phone is null or char_length(payment_phone) <= 30);

comment on table public.orders is 'Store orders, paid on delivery or by MOBA merchant code. total_ugx and item prices come from the browser: treat as a request; verify any merchant-code payment against the merchant account before confirming.';

-- Visitors may insert only these columns (never status, admin_notes, id, created_at).
grant insert (payment_option, payment_method, payment_reference, payment_phone)
  on public.orders to anon;
