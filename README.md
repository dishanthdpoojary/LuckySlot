# LuckySlot

**Pick. Book. Win.** A member reservation portal and separate organizer portal. Next.js App Router, React, TypeScript, Tailwind, Inter, Lucide, PostgreSQL, Supabase Storage and Supabase Realtime. No separate application server.

## First run

Use Node 22.14 or later in the 22.x line with npm. The app uses your configured Supabase database for both local development and deployment. Local changes persist. Use a separate staging project for experiments, especially when testing the permanent draw. Only the automated tests create temporary databases.

1. Follow [Configure hosted Supabase](#configure-hosted-supabase) below. If migrations 001–003 are already installed, run **only** [004_manual.sql](supabase/migrations/004_manual.sql). It permits new manual-confirmation campaigns and leaves old records untouched.
2. Run `npm ci` in the project directory for a fresh checkout. Preserve your existing environment files. Neither credentials nor a preconfigured administrator ship in the source archive.
3. Run `npm run setup`. Choose your own administrator passcode at the hidden prompts. Use a unique 20+ character secret from a password manager. The command checks the hosted services and leaves existing accounts unchanged.
4. Run `npm run check:setup` for a read-only readiness check, then `npm run dev`. Open [Admin sign in](http://localhost:3000/admin/login) and [Member sign in](http://localhost:3000). Use the exact host in APP_ORIGIN.
5. Run `npm run build` followed by `npm start` to test the production build locally. Stop the development server first.

**If PostgreSQL rejects the password** for an existing project, check the role and the pooler host. For a missing, lost or exposed role password, run [reset-runtime-password.sql](supabase/reset-runtime-password.sql) once in the project’s SQL Editor as the owner. This changes the database credential for every deployment using that role. Save the returned password privately and run `npm run setup -- --database-password` from a local terminal. Paste just the new role password at the first hidden prompt. The command updates the matching DATABASE_URL in your environment file after verifying the connection, then guides you through administrator setup. Update any deployed DATABASE_URL separately and redeploy. If the role does not exist, install migration 003 first. Never paste secrets into chat, logs or a committed file.

**MANUAL** uses organizer-reviewed Unpaid/Paid labels. **FREE** uses Pending/Confirmed. The site does not take payments, generate payment links or automatically verify transactions. The organizer is responsible for eligibility, campaign rules and hosting approval.

## Using LuckySlot

1. In **Settings**, enter a WhatsApp number you control, including its international prefix. It is public for support. Choose allowed member countries, selection and pending limits, expiry and announcement. **Booking message** sets the text members see when they open WhatsApp from their receipt. A limit of one token enables single selection. The clock defaults to 30 minutes. Changes apply to new or reversed reservations. Existing deadlines remain in force.
2. Under **Draws**, create an item. Choose a real image, enter 1–2000 tokens, then save a draft or publish. Only one campaign can be current. Archive the previous result first. You can remove an unused draft, replace the image, add numbers, or reduce the count if all removed numbers are free. Previous assignment records remain.
3. Enter a valid Indian or UAE mobile number on the member side. It is self-reported. Select numbers, enter your name and optionally consent to showing it if you win. Only a saved receipt means allocation succeeded. My bookings is scoped to the current guest cookie. Open WhatsApp from the receipt, review the message and press Send yourself. Retry or copy if needed. No delivery or payment is inferred.
4. In **Bookings**, search by name, international phone, reference or exact token. Use the status filter, Confirmations and Members tabs. Select pending rows to approve or release. Members see updates in **My bookings**. Clicking a member's number opens WhatsApp without a prefilled message. Clear all acts on the whole campaign after confirmation, even with a filter applied. An organizer can assign available tokens while open, move pending assignments, extend a timed hold and edit a booking's contact details. Editing contact details resets publication consent. A confirmed token needs a reasoned reversal before release.
5. Pause to suspend assignments, resume to reopen, or close permanently. Finish unresolved reservations, then open **Draws → Automatic draw**. Start Random Draw is final. Archive the drawn campaign when ready for the next. A closed campaign with no active assignments can be archived without a result. **Results** preserves published winners. **Reports** copies lists and downloads private CSV, including expired and cancelled entries. Protect exports. **Settings → Activity** shows the latest 500 events. PostgreSQL retains the full log.

## Configure hosted Supabase

Set `LUCKY_PAYMENT_PHONE` as a server-only variable in `.env.local` and separately in your deployment environment. This optional private reference appears on demand in **Settings → Private payment number**. It may match the public WhatsApp number if you want to use a single number for both. The app does not collect or verify payments. This private number alone does not let members contact the organizer. A public WhatsApp number is required in **Settings** before opening a campaign.

Use a new project per environment and per mode. Avoid changing modes on a populated project. The single active campaign constraint applies across modes. Keep preview deployments off the production database.

1. In the Supabase SQL editor, as the project database owner, run each file once in order. Keep `lucky` outside Data API exposed schemas.
   - [001_core.sql](supabase/migrations/001_core.sql) creates private records, constraints, guards, triggers and two contact-free public projections.
   - [002_supabase.sql](supabase/migrations/002_supabase.sql) configures read-only projection policies for anonymous and authenticated roles, the Realtime publication and private `lucky-items` bucket. Only the server uses a Storage service key. The image route checks publication or an administrator session before serving optimized WebP files. Do not add public bucket access.
   - [003_runtime.sql](supabase/migrations/003_runtime.sql) creates the restricted login role `lucky_runtime` with RLS policies and grants. The role starts without a password. Use an owner connection in psql and run `\password lucky_runtime` to assign a long, randomly generated database password privately. Keep this separate from the portal passcode.
   - [004_manual.sql](supabase/migrations/004_manual.sql) adds the manual confirmation mode. Keep historical test campaigns separate from active production entries.
   - [005_admin_sessions.sql](supabase/migrations/005_admin_sessions.sql) adds admin session metadata (IP, location, OS, device type, browser, timestamps) for **Settings → Active sessions**, remote device logout, and the 2-device concurrent admin limit.
2. Merge keys from `.env.example` into `.env.local` or `.env`. Both the app and setup command load those files. `.env.local` has precedence. Never commit either file.
   - `DATABASE_URL` uses the project's **transaction pooler** connection string with the username `lucky_runtime.PROJECT_REF` and URL-encoded role password. Use the dashboard's exact host, port and database. For a direct connection, use `lucky_runtime` as the username. Use TLS with certificate verification. The driver disables prepared statements for [Supabase transaction pooling](https://supabase.com/docs/guides/database/connecting-to-postgres). The [Supabase 2021 root certificate](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt) is bundled. Keep `DATABASE_CA` empty unless the project requires a replacement CA from Database Settings. Supply a replacement as PEM using escaped newlines. Use a URL without query parameters.
   - `SUPABASE_URL` is the HTTPS project endpoint. `SUPABASE_PUBLISHABLE_KEY` is a publishable key or legacy anon JWT. The browser receives only that public key and project URL. `SUPABASE_SERVICE_ROLE_KEY` is a backend-only service role or secret key for Storage. Never use a public prefix for it.
   - `APP_ORIGIN` is the exact site origin without trailing slash, locally `http://localhost:3000` or a deployed HTTPS origin. Use that hostname consistently. `LUCKY_MODE` must be `MANUAL` or `FREE`. Never deploy `LUCKY_TEST_DATABASE` or `LUCKY_BOOTSTRAP`.
3. Complete administrator setup in the terminal as described above. Normal passcode changes are under **Settings** and revoke other sessions. For trusted recovery only, run `npm run setup -- --rotate` to replace the passcode and revoke all admin sessions. Do not load `seed.sql` into the hosted project.

## Deploy from GitHub to Vercel

1. Create a private GitHub repository and commit the source, lockfile and migrations. Exclude secrets, generated files, screenshots and exports. This workspace does not require a Git remote to run locally.
2. Import the repo in Vercel, use the Next.js preset and Node 22.x, install with `npm ci` and build with `npm run build`. Use the default Next.js output. Put functions close to your database. Set the production variables above, including the exact canonical HTTPS domain. Configure separate projects or isolated preview variables for staging. Redeploy after changes.
3. Before opening the site, bootstrap the target database, run the checklist below and review the public terms, privacy notice, support destination, retention schedule and campaign rules with the operator. Confirm the intended operating mode. Keep the private payment reference separate from the public contact.
4. Check [Vercel terms](https://vercel.com/legal/terms) before deployment. Hobby is for personal or non-commercial use. Check current [function limits](https://vercel.com/docs/functions/limitations) and [Supabase quotas](https://supabase.com/pricing). Prototype availability and costs depend on eligibility, network, database, function, storage and Realtime usage. Inactive free Supabase projects can pause. Resume from the project dashboard, check database and bucket availability and reload the site. Keep backups and test restoration before launch.

## Implementation and operating limits

- `app/[[...path]]` resolves the PRD routes and checks sessions before rendering protected content. `app/api/[action]` handles POST requests with an exact Origin, Host and custom request header check. The server reauthorizes each operation independently. `app/image/[key]` is read-only. Public view data includes the organizer's support number, never private member contacts. The public result uses a masked label unless consent was recorded.
- `lib/server/db.ts` provides salted [scrypt](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) credentials, random 256-bit opaque cookies with server-side digest storage, eight-hour admin and seven-day member expiry, and distributed PostgreSQL counters. HTTPS cookies are Secure, HttpOnly and SameSite=Lax. On Vercel, IP buckets use [the platform forwarding header](https://vercel.com/docs/headers/request-headers). Other environments share a conservative local bucket. A different hosting platform needs trusted proxy configuration before public use.
- `lib/server/operations.ts` serializes on a campaign row, locks tokens in numeric order and uses transactional allocation, historical assignments, optimistic versions and request IDs. Expiration runs on reads and writes. A browser timer alone cannot release or approve anything. No scheduler is required. The draw uses Node `crypto.randomInt` on the ordered confirmed set. The database verifies the snapshot, winner and consent before storing the unique result. Application users cannot redraw. Infrastructure owners retain administrative power.
- Uploads are capped at 5 MiB, with browser resizing for large files to stay under Vercel's default request limit. Sharp validates actual content, limits pixels and re-encodes without metadata. Storage writes occur outside PostgreSQL's rollback guarantees. Check for unreferenced private files after failed saves, replacement or draft deletion. Delete only objects absent from `lucky.campaigns.image_key` after checking for ongoing uploads.
- Focused tabs use contact-free Realtime invalidations plus a 15-second fallback, reconnect and focus refresh. Private information is fetched only through authorized routes. Records are paginated in the browser. Very large histories may need server-side paging or streaming exports before hitting provider response limits. Define how long to retain private records, exports, logs and backups. Historical data is not automatically purged.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:browser
npm run build
npm start
```

Run browser checks with the dev server stopped. Set `CHROMIUM_PATH` to an installed Chromium executable if needed. Browser tests start a separate database and loopback app on port 3197, use independent browser contexts, and capture review images in ignored `test-output/`. The PostgreSQL tests execute all migrations with local stand-ins for Supabase's Storage catalog, publication and roles. They test actual database locks, concurrency, visibility, expiry races, pause, limits, resizing, reversal, cancellation, one permanent draw, validation and access control. `npm start` requires hosted configuration for usable bookings.

### Hosted release checklist

- Inspect `pg_publication_tables` for `supabase_realtime`. Only `public.public_token_state` and `public.campaign_state` should be published for LuckySlot. Check that an anonymous client can read their safe columns, cannot write, cannot access `lucky`, and cannot read the private bucket directly.
- Sign in as admin. Upload an image and save a draft. In a separate guest context, request the draft image URL and expect 404. Publish and verify it renders. Try invalid and oversized files. Check 1 and 2000 tokens, and reject 0, 2001 and non-integers.
- Open two separate browsers with the same self-reported phone. Select overlapping tokens, submit concurrently and verify one complete reservation and one conflict. Confirm the second session cannot retrieve the first receipt. Inspect Realtime frames for absence of member data. Disable and restore the network, then verify stale selections disappear and polling recovers.
- Pause and confirm server rejection. Release individual and bulk pending entries. Test a short expiry, extension, reversal with reason and stale approval after rebooking. Check expiry-off manual release. Review the receipt and encoded WhatsApp destination without sending a message to test numbers.
- Close and resolve all entries. Finalize from two administrator windows. Verify a single stored row, stable winner, masked name without consent, public history after archive, audit entries and safe private CSV. Rotate the passcode and confirm the other session expires.
- Check entry, booking, campaign form, admin bookings and winner layouts at 320, 360, 390, 768, 1024 and 1440 px. Check keyboard focus, touch controls, real phone keyboards, empty states, sign-out and a fresh session. Verify configuration errors never produce a success receipt.
