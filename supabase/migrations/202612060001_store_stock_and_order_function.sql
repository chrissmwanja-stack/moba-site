-- Store: server-side order pricing, stock tracking and order references.
--
-- Safe to run more than once. Apply this BEFORE deploying the matching website code.
-- Direct inserts into public.orders stay open until 202612060002 closes them, so the
-- old website keeps working during the switch.
--
-- What it adds
--   product_stock          optional stock count per product (and per size). A product with no row is
--                          not tracked, exactly as before.
--   store_stock_public()   what the Store page reads to show "Only 3 left" and to disable sold-out sizes.
--   place_store_order()    the only way (after 202612060002) to create an order. It takes just the
--                          product ids, sizes and quantities from the browser, then looks up the real
--                          price and name on the published product, checks and reduces stock, makes the
--                          reference and saves the order in one step.
--   restore on cancel      marking an order Cancelled in the admin puts its stock back.

-- ---------------------------------------------------------------------------
-- 1. Stock
-- ---------------------------------------------------------------------------
create table if not exists public.product_stock (
  product_id text    not null check (char_length(product_id) between 1 and 80),
  size       text    not null default '' check (char_length(size) <= 20),  -- '' = product has no sizes
  qty        integer not null check (qty >= 0 and qty <= 100000),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (product_id, size)
);
comment on table public.product_stock is 'Units in hand per product and size. No row = not tracked (unlimited). Reduced by place_store_order, restored when an order is cancelled.';

alter table public.product_stock enable row level security;
revoke all on public.product_stock from anon, authenticated;
grant select, insert, update, delete on public.product_stock to authenticated;

drop policy if exists "staff manage stock" on public.product_stock;
create policy "staff manage stock" on public.product_stock
  for all to authenticated
  using ((select public.moba_can_edit_content()))
  with check ((select public.moba_can_edit_content()));

create or replace function public.product_stock_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;
drop trigger if exists product_stock_touch on public.product_stock;
create trigger product_stock_touch before insert or update on public.product_stock
  for each row execute function public.product_stock_touch();

-- Public read of the counts: { "tee-navy": { "S": 4, "M": 0 }, "book-lamp-on-a-hill": { "": 12 } }
create or replace function public.store_stock_public()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(product_id, sizes), '{}'::jsonb)
  from (
    select product_id, jsonb_object_agg(size, qty) as sizes
    from public.product_stock
    group by product_id
  ) s;
$$;
revoke all on function public.store_stock_public() from public;
grant execute on function public.store_stock_public() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Orders: remember what stock was taken so a cancellation can give it back
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists stock_taken    jsonb,
  add column if not exists stock_restored boolean not null default false;
comment on column public.orders.stock_taken is 'Stock lines reduced when the order was placed: [{ product_id, size, qty }]. Used to restore stock on cancellation.';

-- ---------------------------------------------------------------------------
-- 3. place_store_order
-- ---------------------------------------------------------------------------
-- p is a JSON object:
--   { items:[{ product_id, size?, qty, preorder? }], name, phone, email, cohort?, address, notes?,
--     payment_option, payment_method?, payment_reference?, payment_phone? }
-- Returns { ok:true, ref, total_ugx, items:[...] } or { ok:false, error:'message for the customer' }.
-- Prices, names and totals sent by the browser are ignored on purpose.
create or replace function public.place_store_order_run(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items     jsonb := '[]'::jsonb;
  v_taken     jsonb := '[]'::jsonb;
  v_total     bigint := 0;
  v_line      jsonb;
  v_pid       text;
  v_size      text;
  v_qty       integer;
  v_pre       boolean;
  v_prod      jsonb;
  v_sizes     text[];
  v_label     text;
  v_price     bigint;
  v_stock     integer;
  v_name      text;
  v_phone     text;
  v_email     text;
  v_address   text;
  v_option    text;
  v_method    text;
  v_reference text;
  v_ref       text;
  v_tries     integer := 0;
  v_seen      text[] := '{}';
  v_key       text;
begin
  if jsonb_typeof(p) is distinct from 'object' or jsonb_typeof(p->'items') is distinct from 'array' then
    raise exception 'MOBA_ORDER:%', 'Your cart could not be read. Please refresh the page and try again.';
  end if;
  if jsonb_array_length(p->'items') not between 1 and 30 then
    raise exception 'MOBA_ORDER:%', 'Your cart is empty or too large.';
  end if;

  -- Customer details (the table constraints re-check these as a second line of defence).
  v_name      := btrim(coalesce(p->>'name', ''));
  v_phone     := btrim(coalesce(p->>'phone', ''));
  v_email     := btrim(coalesce(p->>'email', ''));
  v_address   := btrim(coalesce(p->>'address', ''));
  v_option    := coalesce(nullif(p->>'payment_option', ''), 'on_delivery');
  v_method    := nullif(btrim(coalesce(p->>'payment_method', '')), '');
  v_reference := nullif(btrim(coalesce(p->>'payment_reference', '')), '');

  if char_length(v_name) not between 2 and 120 then
    raise exception 'MOBA_ORDER:%', 'Please enter your full name.';
  end if;
  if char_length(v_phone) not between 5 and 30 then
    raise exception 'MOBA_ORDER:%', 'Please enter a phone number we can call.';
  end if;
  if char_length(v_email) > 254 or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'MOBA_ORDER:%', 'Please enter a valid email address.';
  end if;
  if char_length(v_address) not between 3 and 300 then
    raise exception 'MOBA_ORDER:%', 'Please enter a delivery address or area.';
  end if;
  if v_option not in ('on_delivery', 'merchant_code') then
    raise exception 'MOBA_ORDER:%', 'Please choose how you would like to pay.';
  end if;
  if v_option = 'merchant_code' then
    if v_method is null or v_method not in ('MTN MoMoPay', 'Airtel Money') then
      raise exception 'MOBA_ORDER:%', 'Choose whether you paid with MTN MoMoPay or Airtel Money.';
    end if;
    if v_reference is null or char_length(v_reference) not between 3 and 100 then
      raise exception 'MOBA_ORDER:%', 'Enter the transaction reference from your payment confirmation.';
    end if;
  else
    v_method := null;
    v_reference := null;
  end if;

  -- A person may place a few orders, not hundreds (stops stock being tied up by a script).
  if (select count(*) from public.orders o
       where lower(o.email) = lower(v_email) and o.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'MOBA_ORDER:%', 'You have placed several orders in the last hour. Please wait a little, or contact us.';
  end if;

  -- Work through the lines in a fixed order so two orders cannot lock stock rows against each other.
  for v_line in
    select value from jsonb_array_elements(p->'items') order by value->>'product_id', value->>'size'
  loop
    v_pid  := btrim(coalesce(v_line->>'product_id', ''));
    v_size := btrim(coalesce(v_line->>'size', ''));
    v_pre  := coalesce((v_line->>'preorder')::boolean, false);
    begin
      v_qty := (v_line->>'qty')::integer;
    exception when others then
      v_qty := null;
    end;
    if v_pid = '' or v_qty is null or v_qty < 1 or v_qty > 20 then
      raise exception 'MOBA_ORDER:%', 'One of the quantities in your cart is not valid. Please check your cart.';
    end if;

    v_key := v_pid || '|' || v_size || '|' || v_pre::text;
    if v_key = any (v_seen) then
      raise exception 'MOBA_ORDER:%', 'Your cart lists the same item twice. Please refresh the page and try again.';
    end if;
    v_seen := v_seen || v_key;

    -- The published product is the only source of price and name.
    select c.live into v_prod
      from public.site_content c
     where c.kind = 'product' and c.live is not null and c.live->>'id' = v_pid
     limit 1;
    if v_prod is null then
      raise exception 'MOBA_ORDER:%', 'An item in your cart is no longer in the store. Please remove it and try again.';
    end if;
    if coalesce((v_prod->>'soldOut')::boolean, false) then
      raise exception 'MOBA_ORDER:%', format('Sorry, %s is sold out.', v_prod->>'name');
    end if;
    if v_prod->>'availability' = 'coming-soon' then
      raise exception 'MOBA_ORDER:%', format('%s is not available to order yet.', v_prod->>'name');
    end if;
    if v_pre and v_prod->>'availability' is distinct from 'preorder' then
      raise exception 'MOBA_ORDER:%', format('%s is no longer a pre-order item. Please remove it and add it again.', v_prod->>'name');
    end if;
    if not v_pre and v_prod->>'availability' = 'preorder' then
      v_pre := true; -- never sell a pre-order item as in-stock
    end if;

    -- Size must be one the product really has (or none at all).
    v_sizes := array(select btrim(s) from unnest(string_to_array(coalesce(v_prod->>'sizes', ''), ',')) s where btrim(s) <> '');
    if coalesce(array_length(v_sizes, 1), 0) > 0 then
      if v_size = '' or not (v_size = any (v_sizes)) then
        raise exception 'MOBA_ORDER:%', format('Please choose a size for %s.', v_prod->>'name');
      end if;
    else
      v_size := '';
    end if;

    v_price := round(coalesce((v_prod->>'price')::numeric, 0));
    if v_price <= 0 then
      raise exception 'MOBA_ORDER:%', format('%s has no price yet and cannot be ordered.', v_prod->>'name');
    end if;

    v_label := case when v_prod->>'variant' is not null and v_prod->>'variant' <> ''
                    then (v_prod->>'name') || ' (' || (v_prod->>'variant') || ')'
                    else v_prod->>'name' end;
    if v_pre then v_label := 'Pre-order: ' || v_label; end if;
    if v_size <> '' then v_label := v_label || ', size ' || v_size; end if;

    -- Stock: only for in-stock (not pre-order) items that have a stock row.
    if not v_pre then
      select s.qty into v_stock
        from public.product_stock s
       where s.product_id = v_pid and s.size = v_size
         for update;
      if found then
        if v_stock < v_qty then
          raise exception 'MOBA_ORDER:%', case when v_stock <= 0 then format('Sorry, %s is sold out.', v_label)
                 else format('Sorry, only %s of %s left. Please reduce the quantity.', v_stock, v_label) end;
        end if;
        update public.product_stock s set qty = s.qty - v_qty where s.product_id = v_pid and s.size = v_size;
        v_taken := v_taken || jsonb_build_array(jsonb_build_object('product_id', v_pid, 'size', v_size, 'qty', v_qty));
      end if;
    end if;

    v_items := v_items || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id',         case when v_size <> '' then v_pid || ':' || v_size else v_pid end || case when v_pre then ':preorder' else '' end,
      'product_id', v_pid,
      'size',       nullif(v_size, ''),
      'name',       v_label,
      'price',      v_price,
      'qty',        v_qty,
      'preorder',   case when v_pre then true else null end
    )));
    v_total := v_total + v_price * v_qty;
  end loop;

  -- A fresh reference (retry on the rare clash).
  loop
    v_ref := 'MOBA-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when not exists (select 1 from public.orders o where o.ref = v_ref);
    v_tries := v_tries + 1;
    if v_tries > 10 then
      raise exception 'MOBA_ORDER:%', 'We could not create your order reference. Please try again.';
    end if;
  end loop;

  insert into public.orders (ref, name, phone, email, cohort, address, notes, items, total_ugx,
                             payment_option, payment_method, payment_reference, payment_phone, stock_taken)
  values (v_ref, v_name, v_phone, v_email,
          nullif(left(btrim(coalesce(p->>'cohort', '')), 10), ''),
          v_address,
          nullif(left(btrim(coalesce(p->>'notes', '')), 1000), ''),
          v_items, v_total::integer,
          v_option, v_method, v_reference,
          nullif(left(btrim(coalesce(p->>'payment_phone', '')), 30), ''),
          case when jsonb_array_length(v_taken) > 0 then v_taken else null end);

  return jsonb_build_object('ok', true, 'ref', v_ref, 'total_ugx', v_total, 'items', v_items,
                            'name', v_name, 'email', v_email, 'payment_option', v_option);
end;
$$;
revoke all on function public.place_store_order_run(jsonb) from public;

-- The function the website calls. Any problem inside place_store_order_run raises, and the
-- exception block below undoes everything that attempt did (stock taken, order saved), then
-- hands the customer a plain message. No half-finished order can leave stock reduced.
create or replace function public.place_store_order(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.place_store_order_run(p);
exception
  when raise_exception then
    if position('MOBA_ORDER:' in sqlerrm) = 1 then
      return jsonb_build_object('ok', false, 'error', substr(sqlerrm, length('MOBA_ORDER:') + 1));
    end if;
    return jsonb_build_object('ok', false, 'error', 'We could not save your order. Please try again.');
  when others then
    return jsonb_build_object('ok', false, 'error', 'We could not save your order. Please check your details and try again.');
end;
$$;
revoke all on function public.place_store_order(jsonb) from public;
grant execute on function public.place_store_order(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Cancelling an order puts its stock back (once)
-- ---------------------------------------------------------------------------
create or replace function public.orders_restore_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare l jsonb;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled'
     and new.stock_taken is not null and not coalesce(old.stock_restored, false) then
    for l in select value from jsonb_array_elements(new.stock_taken) loop
      update public.product_stock s
         set qty = s.qty + (l->>'qty')::integer
       where s.product_id = l->>'product_id' and s.size = coalesce(l->>'size', '');
    end loop;
    new.stock_restored := true;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_restore_stock on public.orders;
create trigger orders_restore_stock before update on public.orders
  for each row execute function public.orders_restore_stock();

comment on table public.orders is 'Store orders, created only by place_store_order(), which sets prices and totals from the published products. Pay on delivery or by MOBA merchant code; verify any merchant-code payment against the merchant account before confirming.';
