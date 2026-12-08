# MOBA Supabase admin login setup

1. Copy `.env.example` to `.env.local` and set the project's URL and **anon/publishable** key. Never put a service-role key in frontend env variables.
2. In Supabase Auth, disable public signups. Create/invite the intended admin user in the dashboard.
3. Run `migrations/202610260001_moba_admin_allowlist.sql` in the Supabase SQL Editor.
4. Find the admin's UUID in Authentication → Users, then run:

   ```sql
   insert into public.moba_admins (user_id) values ('ADMIN-USER-UUID');
   ```

5. Add the site URL and local development URL under Authentication → URL Configuration / Redirect URLs as needed.
6. Start the Vite site. Admin login is at `/admin/login`; `/admin` checks both the Auth session and the database allowlist.

The browser anon key is designed to be public. Authorization relies on Supabase Auth plus the allowlist function; never expose a service-role key. This only establishes administrator sign-in—site content/data permissions should get their own RLS policies as those features are built.

## Member accounts, register and cards

1. In Supabase Authentication > Sign In / Providers > Email: keep sign-ups **enabled** (members create their own accounts) and turn **Confirm email** on. Set the minimum password length to 8 or more.
2. Authentication > Emails: set up custom SMTP (for example Resend or Brevo). The built-in sender allows only a handful of emails an hour, which is not enough for confirmation and reset emails.
3. Authentication > URL Configuration: add `https://www.mwirian.org/member`, `https://www.mwirian.org/member/reset` and the local dev equivalents to Redirect URLs.
4. Consider turning on CAPTCHA protection (Authentication > Attack Protection): sign-up is now open to anyone with the site's public key.
5. Run `migrations/202610270002_members.sql` in the SQL Editor (after the two earlier migrations).
6. Add every school house to `public.moba_houses` (name + 3-letter code) and to `houses` in `src/data/content.js`. A member whose house is not in the table cannot be approved.
7. Day to day: new sign-ups appear under **Member register** on `/admin` with status `pending`. Check the cohort and house, then set status to `active`. That issues the permanent MOBA number (`MWI-1995-HAN-023`). Record a paid subscription by setting **Subscribed until**.

Notes: the MOBA number is built once, at first approval, and never changes (fix cohort/house *before* approving). Deleting a register row does not delete the sign-in account; remove that under Authentication > Users as well.

## Editing website content (news, photos, Mwirians, archives, projects, leadership, site details)

Admins and editors change the website from `/admin/content`. Everything is saved as a **draft** first and only appears on the website when someone presses **Publish**.

1. Run `migrations/202610270003_site_content.sql` in the SQL Editor (after the earlier ones). It is safe to run twice. It creates the content tables, the `moba_editors` list and a public storage bucket called `site-media` for pictures and PDFs.
2. **Roles.** Admins (the `moba_admins` list) can edit content and also see orders and the member register. **Editors** can edit content only. To add an editor, create their account under Authentication > Users, then run:

   ```sql
   insert into public.moba_editors (user_id)
   select id from auth.users where email = 'editor@example.com';
   ```

   Admins and editors are staff, not members: run `migrations/202610300002_staff_have_no_member_profile.sql` once, and from then on adding someone to `moba_admins` or `moba_editors` removes the pending row the member register creates for every new login (an approved member's record, or one with a MOBA number, is never removed). Editors sign in at `/admin/login` and land on the content screen. Only admins can delete something that is on the website; editors use **Take off website** instead.
3. **First time in each section.** The website is still showing the content that ships with the code (`src/data/content.js`). Open a section and press **Import current ...** once. That copies what is on the site into the editor, already published, so nothing changes visibly. From then on that section is controlled from the admin screen and edits to `content.js` for it are ignored. Archives and Prominent Mwirians start empty, so there is nothing to import.
4. **Pictures** are shrunk in the browser and saved as WebP (gallery photos get a large and a small copy). PDFs for the archive can be up to 25 MB (run `migrations/202610300001_archive_pdf_limit.sql` once to raise the storage limit from 10 MB; if a larger file is still refused, check the project-wide upload limit under Storage settings). In an archive record, the year is optional (no year lists it under Undated), the period field lets you show something like 1988/89, and the cover picture appears on the card.
5. **Who can publish.** At the moment anyone who can edit can publish. To make editors save drafts only, so an administrator approves changes, change `moba_can_edit_content()` to `moba_is_admin()` inside `moba_publish_content` and `moba_unpublish_content` in the migration and run it again.

Order changes in the lists (arrows) and gallery uploads that are already published take effect immediately; everything else waits for Publish. If Supabase is unreachable the website falls back to the content in `content.js`.


## Editing remaining built-in content

The admin content editor also supports the history timeline, About page copy, store products, membership plans and cohorts. Apply the follow-up migration `migrations/202610270004_editable_static_content.sql` after the site-content migration. For each section currently served from `src/data/content.js`, choose **Import current ...** once in `/admin/content`; the import is published without changing how the live page looks. About is a single editable record: open **About page** and save/publish the initial values.

## Editing life members and headmasters

Apply `migrations/202610290001_editable_rosters.sql` after the earlier content migrations. In `/admin/content`, open **Life members** and choose **Import current life members** once, then open **Headmasters** and choose **Import current headmasters** once. Each import preserves the current public list and makes every entry editable.

Both sections support adding, editing, removing, reordering, drafts and publishing. Life members have a public display name; headmasters have a name and a **Years / note** field so details such as “Acting” are preserved. The Membership page automatically balances the life-member columns and numbering when the list changes. Until a section is imported, its public page continues to use the built-in fallback list.

## Activity log for a shared admin login (who changed what)

Several people use the one admin login, so Supabase alone cannot say who made a change. After signing in, each person picks their name and enters a personal PIN (**Who is editing?**). The database ties that choice to that browser sign-in and writes every change to `moba_audit_log` with the person's name.

1. Run `migrations/202610310001_editor_audit_trail.sql` in the SQL Editor (after the earlier ones). It is safe to run twice. Deploy the matching website code first or at the same time; the site keeps working in either order.
2. Then run `migrations/202610310002_revoke_anon_editor_functions.sql`, which closes the editor functions to anonymous visitors (also safe to run twice).
3. Then run `migrations/202610310003_revoke_anon_role_check_functions.sql`, which does the same for the admin and editor role checks and the publish and import functions.
4. Open `/admin`. The first administrator to arrive sees **Set up the activity log**: enter your name and choose a PIN (6 to 12 digits). Then open **Activity log** (top bar), go to the **Editors** tab and add the other people, each with their own PIN.
5. From then on, nothing can be saved on the admin pages until someone has chosen a name. Until the first editor exists, changes are still logged, as "Nobody chosen yet".

What is recorded
- Website content (news, photos, archives, leadership and so on): who, when, and the before and after text. **Restore as draft** on an entry brings an earlier version back; nothing goes live until it is published.
- Member register, store orders, membership applications, funeral cover, member details, profile requests and private notes: who changed which record, its new status, and the names of the fields that changed. The personal details themselves are not copied into the log.
- Sign-ins to editing, wrong PINs, PIN changes and resets, and editors added or disabled.
- Changes made directly in the Supabase dashboard or SQL editor appear as "Database (direct)".
- Not recorded: file uploads in Storage (the file's address is saved in the content item, which is recorded), and members or visitors changing their own details.

Day to day
- A person's choice ends after 30 quiet minutes in the browser, after 8 hours at the latest, or when they sign out or press **Not you? Switch**. Two people can be signed in with the shared login at the same time; each browser has its own choice.
- Five wrong PINs for one name lock that name for 15 minutes.
- Anyone can change their own PIN from the bar at the top (the current PIN is needed). An administrator can reset someone's PIN on the **Editors** tab; the reset is logged under the name of the person who did it. At least one editor must stay active.
- The log cannot be edited or deleted from the website or the API. Only administrators can read it.
- Honest limit: this attributes changes to whoever knew the PIN. If two people share a PIN, the log cannot tell them apart, and anyone who can open the Supabase dashboard can still change data directly (those changes are logged as "Database (direct)", but a person with dashboard access could also alter the log).

## Store: server-side prices, stock and order emails

Orders are created only by the database function `place_store_order`. The browser sends which products, sizes and quantities; the database looks up the real price on the published product, checks and reduces stock, makes the order reference and saves the order. Customers get a confirmation email from the Cloudflare function `/api/order`.

1. **Import the products once.** In `/admin/content`, open **Store products** and press **Import current products** if you have not already. Prices are read from the published products in the database, so an order for a product that is not imported is refused ("no longer in the store").
2. Run `migrations/202612060001_store_stock_and_order_function.sql` in the SQL Editor (safe to run twice). Do this BEFORE deploying the website code.
3. Deploy the website (push to `main`).
4. In Cloudflare Pages > Settings > Variables and secrets (Production) add: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (same public values as the `VITE_` ones), and the secret `RESEND_API_KEY`. Optional: `ORDER_FROM` (default `MOBA Store <info@mwirian.org>`), `ORDER_NOTIFY_TO` and `ORDER_REPLY_TO` (default `info@mwirian.org`). Redeploy once so the function sees them.
5. Place one test order (pay on delivery). Check the confirmation email arrives, the order shows in Admin > Store orders, then cancel it.
6. Run `migrations/202612060002_close_direct_order_insert.sql`. From then on nobody can insert into `orders` directly.
7. **Stock:** `/admin/stock` (admins and editors). Type how many you have for each product or size. An empty box means "not counted" and the item stays available. Orders reduce the count; marking an order **Cancelled** puts its items back (once). Pre-order items are never limited by stock.

## Reply by email from the admin dashboard

Admin > any card with an email address (Messages, Member register, Store orders, Membership, Funeral cover...) has a **Reply by email** button.

1. Run `supabase/migrations/202612070003_admin_email_log.sql` in the SQL Editor. It records who emailed which address (not the message text).
2. It uses the same Cloudflare settings as store orders: `SUPABASE_URL`, `SUPABASE_ANON_KEY` and the secret `RESEND_API_KEY`. Optional: `REPLY_FROM` (default `Mwiri Old Boys Association <info@mwirian.org>`, the domain must be verified in Resend), `ORDER_NOTIFY_TO` (the association inbox that receives a BCC copy of every reply) and `ORDER_REPLY_TO` (where the member's answer goes). Both default to `info@mwirian.org`.
3. Only a signed-in administrator can send: the website function checks this with the database before it sends anything. Without `RESEND_API_KEY` the button shows a link that opens the message in your own email app instead.

## Approvers (dashboard helpers)

An **approver** can use `/admin` (all tabs: member register, store orders, membership, funeral cover, member details, profile requests, messages, contributions) when the administrator is away. They cannot edit or publish website content, change store stock, or see the activity log. What they change is still recorded in the activity log under their own name.

1. Run `migrations/202612080002_dashboard_approvers.sql` in the SQL Editor (after the earlier ones; safe to run twice). Do this BEFORE deploying the website code that shows the approver screens.
2. Each approver signs in with their own account (an existing member login works, or create one under Authentication > Users). Then run:

   ```sql
   insert into public.moba_approvers (user_id, name)
   select id, 'Full Name' from auth.users where email = 'person@example.com';
   ```

3. They sign in at `/admin/login` and land on the dashboard. There is no shared login and no PIN for approvers.
4. To switch someone off: `update public.moba_approvers set active = false where name = 'Full Name';`
5. Approvers can delete members and correct member numbers, like administrators, but never staff accounts (admin, editor or approver).
