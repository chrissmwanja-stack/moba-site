# Store: server-side prices, stock tracking, confirmation emails

Apply with `git apply --binary store-server-orders.patch`, then follow "Store: server-side prices, stock and order emails" in `supabase/SETUP.md` (migration 1, deploy, Cloudflare variables, test order, migration 2).

Order matters: migration `...0001` first, then deploy, then `...0002`. Running `...0002` before the new site is live would stop the old order form from working.
