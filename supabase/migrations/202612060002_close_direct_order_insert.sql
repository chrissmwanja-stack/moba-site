-- Store: orders can now be created only through place_store_order() (see 202612060001).
--
-- Run this AFTER the website that calls place_store_order is live. From then on a visitor cannot
-- insert into public.orders directly, so nobody can send their own prices or totals.
-- Safe to run more than once.

revoke insert on public.orders from anon, authenticated;
drop policy if exists "public can submit" on public.orders;
