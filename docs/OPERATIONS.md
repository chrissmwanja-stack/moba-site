# Current operations runbook

This is the authoritative routine guide for the repository. Documents in `docs/patch-notes/` explain historical changes and must not be used as the current installation sequence.

## 1. Before merging

Use Node 22 and a clean dependency install:

```sh
npm ci
npm run check
npx playwright install --with-deps chromium  # once per machine/runner
npm run test:browser
```

`npm run check` performs lint, unit tests, migration consistency and a production build. Local browser tests exercise the generated `dist/` build at desktop and mobile sizes and run automated WCAG A/AA checks on the public routes. Do not merge with a failing check merely because the public site still renders.

For a change to Supabase policies, functions or grants, also run the read-only anonymous checks with the public environment values:

```sh
npm run test:security
```

Review `npm audit` periodically. Do not apply `npm audit fix --force` without checking framework upgrades and rerunning the full suite.

## 2. Build and deployment

- Build command: `npm ci && npm run build`
- Output directory: `dist`
- Runtime: static files plus Supabase; there is no Node server in production.
- Public build variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and optionally `VITE_WEB3FORMS_KEY`.
- Never configure a Supabase service-role/secret key in the static site's environment.
- Preserve the SPA fallback in `public/_redirects` and response headers in `public/_headers` on the hosting platform.

After deployment, the **Production smoke** GitHub workflow should run automatically when the host emits a successful deployment status. It always targets `https://www.mwirian.org` unless manually given another origin. To run it manually, open **GitHub → Actions → Production smoke → Run workflow**.

If automation is unavailable, run:

```sh
npm ci
npx playwright install --with-deps chromium
npm run test:browser:prod
npm run test:security
```

A production smoke failure is a release signal: inspect the Playwright artifact, identify whether the fault is code, content, environment, hosting or Supabase, and roll back a code deployment when necessary. Do not repair production by repeatedly submitting real forms or orders.

### Share previews and real 404s (Cloudflare Pages Function)

`functions/_middleware.js` runs in front of page addresses (not images, scripts or other files; see `public/_routes.json`) and writes the page's own title, description and share picture into the HTML, so a news story shared on WhatsApp or Facebook shows that story instead of the generic home page. It also returns a real 404 status, with the same friendly not-found screen, for addresses the site does not have. Titles and descriptions come from `src/lib/pageMeta.js`, the same file the browser uses.

- News, project and archive previews read the published content from Supabase and keep it for 5 minutes, so a newly published story is previewed correctly within a few minutes with no rebuild. If Supabase does not answer, the content that ships with the site is used.
- To enable this, add two runtime variables in **Cloudflare → Workers & Pages → the project → Settings → Variables and secrets (Production)**: `SUPABASE_URL` and `SUPABASE_ANON_KEY` (the same public values as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; build variables are not visible to the function at runtime). Never use a service-role key. Without them, fixed pages still get their own previews, and news, project and archive pages use the content that ships with the site.
- Local test: build, then run `npx wrangler pages dev dist` and open the address it prints.
- Test a real share with the Facebook Sharing Debugger and by sending a link to yourself on WhatsApp. Some apps are fussy about WebP pictures; use a JPEG cover for newsletters and important stories.
- This only works on Cloudflare Pages. The site's `_redirects`, `_headers` and this function are Pages features.

## 3. Publishing website content

1. Sign in through `/admin/login` and open `/admin/content`.
2. Save and review the draft, upload/verify media, then publish.
3. Check the affected public route on desktop and mobile, including image loading and links.
4. For Store changes, verify category filtering and Add to cart. For news, verify the date and canonical slug route. For Gallery, verify thumbnails and the lightbox.

Managed sections use published Supabase rows instead of their bundled arrays. If a code edit to `src/data/content.js` does not appear, check whether that content kind is already managed before adding duplicate records. Archives and Prominent Mwirians can legitimately be empty until records are published.

### Publishing a current newsletter PDF

1. Sign in and open **Admin → Content → News & events**.
2. Add an item with the **Newsletter** category, title, publication date and short summary.
3. Upload the PDF in **Newsletter PDF**, or paste an HTTPS link to a PDF hosted elsewhere. An optional front-page picture can be added as **Picture**.
4. Save the draft and publish it. The PDF then appears in **News & Events → Current newsletters**, where visitors can read or download it.

Newsletters do not appear in the upcoming events or earlier news lists. Edit the existing item to replace a PDF or correct its details; do not create a duplicate. When a newsletter becomes historical, add its PDF as an **Archives** record with the **Newsletters** category and remove it from current News & events content. Current and archived newsletters are managed separately.

### Oversized PDFs in the editor

The editor automatically compresses PDFs over 25 MB in the browser before uploading them. Keep the tab open while it processes each page. Compression rebuilds pages as optimized images, so **selectable text, links, form fields and digital signatures are removed**. Open the uploaded PDF and check every page before publishing. If it is still too large, split it into smaller PDFs. Small PDFs are uploaded unchanged. For archival documents that must retain searchable text, compress or OCR them locally before uploading instead of relying on browser compression.

### Archive PDFs from scans

Old scans have no text layer, so nobody can search inside them. Before uploading a scanned PDF to **Admin → Archives**, run `scripts/ocr-pdfs.ps1` on it (setup steps are at the top of the script). It writes a searchable copy to a `searchable` folder and leaves the original untouched. Upload that copy. Keep each file under 25 MB (`MAX_PDF_MB`); if a result is larger, split the original into two PDFs and upload them as separate records. Only publish material the executive is happy to make public.

Admin/editor role setup and feature-specific notes are in `supabase/SETUP.md`. Store orders are now priced and stock-checked by the database (`place_store_order`), so the browser cannot change prices. Merchant-code payments (store and membership) still need manual staff verification against the merchant account before confirming.

## 4. Database migrations

`supabase/migrations/` is the schema source of truth. `npm run check:migrations` checks naming and ordering; it does not prove that a migration is safe to apply.

For a new environment, apply migrations in filename order using the established Supabase workflow. For an existing environment, apply only reviewed migrations that have not yet been applied, and record them in migration history. Do not blindly rerun historical SQL from `docs/patch-notes/` or repeat every migration against production.

Before a production schema change:

1. Confirm a current database backup and a rollback/forward-fix plan.
2. Review RLS policies, grants, triggers, constraints and security-definer functions in the migration.
3. Test on a separate project/restored copy when the change is consequential.
4. Apply the migration and record the result.
5. Run `npm run test:security`, the relevant admin/content check and production browser smoke tests.

## 5. Recovery

### Bad code deployment

Roll back to the last known-good deployment in the hosting provider, then run production smoke tests. Fix forward in Git; do not edit generated `dist/` files on the host.

### Incorrect published content

Use the admin content workflow to correct and republish the item, or take it off the website where that option is available. Verify the public route afterwards. Keep a record of the previous value for significant corrections.

### Supabase unavailable

Public pages can fall back to bundled content, but login, managed updates and database submissions are degraded. Check Supabase status and environment configuration. Do not disable RLS or broaden anonymous grants as an outage workaround.

### Supabase project paused (free tier)

Free-tier projects pause after about 7 days without activity. The **Supabase keep-alive** GitHub workflow (`.github/workflows/supabase-keepalive.yml`) prevents this by making one anonymous, read-only call to `site_content_public` every day at 04:23 UTC. It reuses the `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` Actions secrets and writes nothing. Run it by hand from **GitHub → Actions → Supabase keep-alive → Run workflow**, or locally with `npm run keepalive` (with both variables set).

If a run fails, GitHub emails the repository owner. If the project was paused, open the Supabase dashboard, click **Restore project**, wait until it is healthy, then re-run the workflow. GitHub also disables scheduled workflows in a repository with no activity for 60 days. The workflow's last step re-enables itself on every run, which resets that timer, so a quiet repo does not stop the ping. If a run ever shows as skipped for a long stretch, check the Actions tab and re-enable it by hand. A free project that stays paused for more than 90 days can no longer be restored from the dashboard (only its backup can be downloaded), so act on a failed run promptly. Moving to a paid Supabase plan removes the need for this workflow.

### Submission or notification failure

Check the browser/network error, Supabase table/policy health and optional Web3Forms configuration. Email notification is best-effort and is not a substitute for checking the admin queues. Preserve any user-provided reference and avoid duplicate submissions.

### Suspected key exposure

A public anon/publishable key is expected in the browser. A service-role/secret key is not: revoke/rotate it immediately in Supabase, remove it from build variables and any exposed artifact, review logs/access, and redeploy. Never solve a permissions error by placing the replacement secret in frontend code.

## 6. Backups and routine review

- Use Supabase's backup facilities for the database and maintain an independent recovery plan for critical storage media.
- Periodically export/retain a recoverable copy of critical submissions, member records, orders and published content according to the association's data-governance policy.
- Test restoration on a separate project; a backup that has never been restored is not a verified recovery plan.
- Review admin/editor membership, pending operational queues, anonymous security checks, dependencies, production smoke results and the Supabase keep-alive runs regularly.

## 7. Test-data policy

The committed browser and security suites are read-only with respect to application data. They navigate public pages and use a browser-local cart; they do not submit Contact, membership, funeral-cover, donation or order forms. Any future authenticated or write-path test must use an isolated test project and synthetic data, never the production association database.

## Mwiri Primary School (MPS) members

Run `supabase/migrations/202612080001_mps_members.sql` once in the Supabase SQL Editor. Sign-up then asks which Mwiri school the person attended: Mwiri College (BCM), Mwiri Primary School (MPS) only, or both.

- BCM and "both" members work as before: cohort is the year they started S1, they choose a house, and approval issues `MWI-<cohort>-<house code>-<sequence>`.
- MPS-only members have no house. Their cohort is the year they started P1, and approval issues `MPS-<year>-<sequence>` (for example `MPS-2003-014`).
- If someone picked the wrong school, open them in Admin, Member register and change **School** before approving. After a number is issued the school is locked: use the number correction instead.
- On the Membership payments list an MPS-only member's cohort appears as `MPS 2003`, so it is never read as an S1 year.

## Recording life members and subscriptions

Run `supabase/migrations/202611300002_life_members.sql` once in the Supabase SQL Editor. After that, open a member in Admin, Member register and either set **Subscribed until** or tick **Life member**. A life member counts as subscribed with no date, and their member page and card show "Life member". The public Life Members Roll on the Membership page is managed separately under Website content, Life members.
