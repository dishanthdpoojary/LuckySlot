# LuckySlot — Product Requirements Document

**Version:** 1.1 — minimal blue/coral visual direction  
**Product:** LuckySlot  
**Tagline:** Pick. Book. Win.  
**Document status:** Implementation specification  
**Platforms:** Responsive web (mobile, tablet and desktop)  
**Target stack:** Next.js, TypeScript, Tailwind CSS, Supabase and Vercel

## 1. Product vision

LuckySlot is a premium, mobile-first token reservation and draw management application. Members enter their WhatsApp number without OTP, browse the current item, reserve numbered tokens, provide their name and open WhatsApp to communicate with the organizer. An administrator manages the item, available tokens, confirmation statuses, booking controls and automatic winner announcements.

The design must feel like a polished independent brand, not a clone of the reference Yathi Farms interface. The reference is useful for understanding the booking workflow only.

### 1.1 Objectives

- Make token selection and booking easy on a small phone.
- Give the organizer complete control over campaigns and unpaid reservations.
- Ensure everyone sees reliable, synchronized token availability.
- Prevent duplicate reservations, unauthorized changes and accidental data loss.
- Conduct a fair, automatic, auditable random draw.
- Use a single full-stack application with a low-cost prototype deployment.

### 1.2 Scope and operating mode

The initial delivery supports a clearly labelled demo with simulated confirmations and legally permitted free-entry promotional draws. Do not collect real money, add payment links or enable a paid chance-based campaign without the operator separately establishing legal eligibility and hosting-provider acceptance. For free-entry campaigns, the green status means confirmed/eligible, not payment collected. The demo may use the requested “Paid” and “Unpaid” labels to test the organizer workflow.

There is no integrated payment gateway, OTP, SMS service, automated WhatsApp Business API or member account/password registration. One administrator and one active campaign at a time are sufficient for v1.

## 2. User roles and access

| Role | Access |
|---|---|
| Public visitor | Member entry, public campaign summary and finalized results |
| Member (guest session) | Token availability, booking submission, own current-session booking status, WhatsApp handoff |
| Administrator | Campaigns, images, token settings, bookings, confirmations, member records, draw, exports, settings and activity logs |

A mobile number is self-reported, not verified identity. Members cannot retrieve private booking details simply by entering someone else's number. Own bookings are scoped to an opaque secure browser session; contact information is administrator-only.

## 3. Member requirements

### M01 — Member entry

- Brand logo, title and a single clear form.
- Country selector, default India (+91); UAE (+971) also supported.
- WhatsApp number entry with country-aware validation and canonical international formatting.
- Continue button; no OTP, registration, email or password.
- Create a secure guest session; include logout and a separate admin login link.
- Explain why the phone number is requested and link privacy notice.

### M02 — Active campaign and item details

- Display admin-uploaded item image, item name, optional description, booking status and date if configured.
- Display total, available, reserved/unpaid and confirmed/paid token counts.
- Clearly show empty state when no active campaign exists.
- Show a warning for paused bookings and a finalized result for a drawn campaign.

### M03 — Token grid and selection

- Generate tokens from 1 to N, with 1 <= N <= 2000.
- Default grid order: ascending numerical order.
- Allow one or multiple selections depending on admin settings; preserve selection when paging or filtering.
- Search by exact token number; highlight and bring result into view.
- Filter all, available, reserved and confirmed. Provide pagination (suggested 100 tokens/page) or accessible virtualization.
- Show selected numbers, count, clear selection, and required member-name field.
- Use responsive grid and large touch targets. Never allow horizontal scrolling on small phones.
- Confirm booking only after successful server allocation. Selected state is local, never a reservation.
- If another visitor books a selected number first, remove the unavailable selection, show a specific error and refresh state. Multi-token reservation must be atomic: either all requested slots are assigned or none.
- Reject bookings in paused, closed, drawn or archived campaigns on the server.

### M04 — Token appearance

| Status | Color | Behavior |
|---|---|---|
| Available | Pale blue #EFF6FD, navy border | Selectable |
| Selected | Sky blue #3DA9DD, navy checkmark | Local selection; can deselect |
| Reserved/unpaid | Coral #D7695D | Unavailable to other members |
| Confirmed/paid | Bright green #00C853 | Unavailable; eligible when confirmed |

Use dark ink #102536 for labels on pale blue, sky blue, coral and bright green, and navy #094873 for available-token numbers. Add a compact legend, text equivalents and selected/confirmed checkmarks. Color alone must not carry meaning. Bright green is reserved exclusively for confirmed/paid status; it is not a brand color.

### M05 — Booking and WhatsApp handoff

1. Member selects available tokens and supplies name.
2. Server validates session, campaign state, rate limits, name, number count and token availability.
3. Server atomically stores the booking and assignments, with a unique booking reference.
4. Tokens become reserved/unpaid and the grid updates across devices.
5. Display a success receipt and open an official WhatsApp click-to-chat link addressed to the configured organizer number.
6. The member manually presses Send in WhatsApp.
7. Provide a retry/open WhatsApp button and copy-message option if opening fails.

Example message:

> Hello LuckySlot Admin, I would like to confirm my reservation.  
> Booking: LS-7K2F4Q  
> Item: Example Smart TV  
> Member: Rahul  
> Mobile: +91XXXXXXXXXX  
> Tokens: 12, 15, 25  
> Status: Pending confirmation

Opening WhatsApp is not proof of message delivery or payment. Bookings stay pending until administrator approval or cancellation. No real payment instructions in demo/free-entry mode.

### M06 — Current-session bookings

- Show booking ID, token list, item, dates, pending/confirmed status and expiration time as applicable.
- Provide contact organizer / retry WhatsApp actions.
- Restrict records to the authenticated opaque guest session.
- On a new browser or after logout, do not reveal prior bookings from the same entered phone number.

### M07 — Results

- Publish one final winning token, item image/name and draw date.
- Show winner display name only with appropriate consent; otherwise use a masked label.
- Never expose phone numbers publicly.
- Display a restrained winner announcement and previous finalized draw history; optional short fade-in, no confetti.
- Read results from saved database records; page refresh cannot change the winner.

## 4. Administrator requirements

### A01 — Secure administrator login

- Separate admin passcode page with show/hide, sign in and return-to-member actions.
- Bootstrap a strong administrator secret through server-side setup.
- Salted password hash, rate limits, secure HttpOnly cookies, session expiration and logout.
- Change passcode after verifying current passcode; invalidate other sessions.
- No default public passcode, frontend hardcoding or browser-visible service credentials.
- Authorize every protected server action/API request independently of the UI.

### A02 — Dashboard

- One compact summary strip for total, available, pending, confirmed, unique members and current campaign; avoid a wall of separate decorative metric cards.
- Booking activity and progress for the active campaign.
- Quick actions: create item, manage pending reservations, pause/resume, conduct draw.
- Desktop sidebar; compact mobile drawer.
- Use database counts, never hardcoded production statistics.

### A03 — Campaign creation and management

Required fields:
- Item name
- Item image
- Token count, integer from 1 to 2000

Optional: item description, draw date and member announcement.

- Upload from desktop/phone gallery; image preview; replace image.
- Supported JPG, PNG and WebP; maximum 5 MB (suggested) with optimization and server validation.
- Store images in Supabase Storage; public read for published product images only, admin-only upload/write.
- Configure a draft and generate tokens.
- Edit item data; change token count safely before finalization.
- Increasing count generates additional tokens. Reducing count must fail if it would remove an active reservation or confirmed token, and preserve historical records.
- Create, publish, edit, archive and inspect previous campaigns.
- Delete unused drafts only after confirmation.
- Enforce one active campaign at a time.

### A04 — Campaign state controls

| State | New member bookings | Meaning |
|---|---|---|
| Draft | Disabled | Setup in progress |
| Open | Enabled | Accept new reservations |
| Paused | Disabled | Temporary pause; existing reservations unchanged |
| Closed | Disabled | Ready for draw preparation |
| Drawn | Disabled | Winner finalized |
| Archived | Disabled | Historical record |

Administrator may pause and resume without modifying token assignments. While paused show: “Bookings are temporarily closed. Please try again later.” The booking button reads “Bookings paused”. The server checks campaign state, not merely button state.

Administrator can continue processing existing pending bookings while paused/closed and before the draw; no new assignments after final close. A drawn campaign cannot be reopened or have eligibility-changing records edited.

### A05 — Booking and token management

- View sorted token list with number, member name, WhatsApp number, booking reference, timestamp, status and expiry.
- Search by token, member or phone; filter by status; paginate.
- Assign available tokens on behalf of members while permitted by campaign state.
- Edit member details and change assignments atomically; maintain audit history.
- Cancel one unpaid token or select and cancel multiple unpaid tokens.
- Clear all unpaid tokens after explicit confirmation.
- Release tokens to available immediately; remove active assignment, but retain cancelled history.
- Paid/confirmed tokens cannot be directly deleted or released. Require explicit status reversal with confirmation and reason before cancellation, only before finalization.
- Show expired and cancelled booking history.

### A06 — Confirmation/payment-status management

- Manual confirmation by administrator; no gateway.
- Approve single or multiple pending tokens.
- Record actor, timestamp and previous/new state.
- Mark confirmed tokens bright green; sync with every visitor.
- Reverse incorrect confirmation only before draw; require reason and confirmation.
- For a free promotion use “Confirmed/Pending” terminology; for the demo use “Paid/Unpaid” with visible demo labelling.

### A07 — Reservation expiration and abuse controls

- Manual cancellation/release is mandatory even when expiry is disabled.
- Configurable auto-expiration, suggested default 30 minutes.
- Show remaining time based on server expiration timestamp.
- Admin may extend pending reservations.
- Set maximum tokens per booking and simultaneous pending reservations per session; suggested initial max 10 tokens per booking.
- Apply server-side booking rate limits across sessions where feasible; optional CAPTCHA.
- Expiration is enforced server-side in transactions; browser timer is presentation only.
- Lazy cleanup on availability/booking operations with fallback periodic focused refresh; no assumption of a free background scheduler.
- Explicitly handle races between approval, cancellation, expiry and rebooking. An expired reservation must not be approved after another booking has claimed the token.

### A08 — Member and WhatsApp management

- View private member names, normalized numbers, active and historical reservations.
- Search and filter; edit member record as appropriate.
- Open member's WhatsApp chat for manual confirmation.
- Configure organizer number and booking/confirmation message templates.
- Validate and normalize the destination; encode message parameters safely; never use unofficial WhatsApp automation.

### A09 — Automatic random winner (no manual selection)

- Separate draw page with item, token counts, eligible count and Start Random Draw action.
- Only permitted demo/free-entry campaigns can execute in initial version.
- Close bookings and resolve outstanding pending entries first.
- Create immutable snapshot of eligible confirmed tokens. Each eligible token has exactly one equal chance.
- Reject a draw with zero eligible tokens.
- Use backend cryptographic randomness with unbiased selection; not Math.random or browser randomness.
- Lock campaign, snapshot candidates, choose and commit exactly one winner in a transaction.
- Unique campaign-to-result database constraint. Repeated or concurrent requests return existing result or conflict, never replace it.
- A brief optional fade-in reveals the already stored result; visual animation must never choose the winner.
- Publish finalized result; persist draw time, candidate snapshot, winner token, participant count, audit metadata.
- Do not permit manual winner, redraw/override or result deletion via the admin interface.
- Respect reduced-motion settings and support a no-animation reveal.

### A10 — Reports and settings

- Copy complete, confirmed and unpaid token lists.
- CSV export with appropriate escaping and prevention of spreadsheet formula injection.
- Reports for archived campaigns and cancelled reservations.
- Settings for supported countries, WhatsApp destination/templates, reservation duration and toggle, selection limits, member announcement and passcode.
- Activity logs: campaign state, reservation cancellations, confirmation reversals, draw finalization and protected settings changes.
- Logs must not expose credentials or unnecessary contact data.

## 5. Premium UI/UX specification

### 5.1 Design direction — simple, premium, human-designed

Use a quiet, editorial, modern service-site aesthetic. Prioritize clarity and useful content over decoration. LuckySlot should feel like a small, carefully crafted product, not a generically generated AI dashboard. Use a simple LuckySlot wordmark and an optional minimal ticket mark; no gradients, decorative sparkles, mascots or oversized marketing sections.

**The four brand colors are fixed and must be used consistently:**

| Design token | Exact color | Purpose |
|---|---|---|
| Primary navy | #094873 | Brand wordmark, headers, primary buttons, active navigation |
| Sky blue | #3DA9DD | Selected tokens, subtle accents, focus highlights |
| Ice blue | #EFF6FD | Overall page background, available tokens, subtle secondary surfaces |
| Coral | #D7695D | Pending/unpaid tokens, warning accents, destructive actions |
| White (neutral) | #FFFFFF | Content surfaces |
| Dark ink (neutral) | #102536 | Main text and accessible status text |
| Muted slate (neutral) | #526478 | Secondary text |
| Pale border (neutral) | #D8E4EF | Subtle separators and outlines |
| Confirmed/paid status only | #00C853 | Bright green, preserving the required confirmation signal |

Navy buttons use white text; dark ink is used on sky blue, coral and bright green where white would lack contrast. Coral is an alert/status accent rather than a general action color. Use navy for the primary CTA. The four supplied colors are the entire brand palette; neutrals and the paid-status green are functional exceptions.

Use a single clean typeface (Inter, Plus Jakarta Sans or a system sans-serif), regular/medium/semibold weights, body 14–16 px, modest page headings 24–30 px, tabular figures, 8 px spacing rhythm and subtle 8–12 px corner radii. Prefer flat white surfaces, one-pixel borders and very restrained shadows; avoid giant pill buttons and excessive card nesting. Use typography and whitespace to establish hierarchy.

**Do not add AI-style filler:** no oversized hero slogans, feature marketing sections, unnecessary badges or eyebrow labels, icons on every heading, gradients, glassmorphism, glowing borders, decorative blobs, illustrations generated merely to fill space, confetti, fake charts, animated counters, or cards inside cards. Show product photography only when the admin uploads a real item image. Keep the same visual system across the member and admin portals.

### 5.2 Member desktop (>= 1024 px)

- Small navy/white wordmark header, concise links for Results, logout and Admin.
- Login: one clean centered form, country and phone input, one primary button; no split marketing panel.
- Booking: a centered content area (approximately 920–1120 px), compact item photo and details at the top; a single line/wrap of token counts and booking status.
- Token grid is the main content. Keep a compact status legend and a shared search/filter row. Place name and booking action in a simple summary beneath the grid or alongside when wide.
- Use a single restrained divider between sections. Keep primary action prominent without oversized banner cards.
- Simple footer: terms, privacy, and WhatsApp support.

### 5.3 Member mobile (320–767 px)

- Design first for 360/390 px portrait; support 320 px and larger.
- Compact header, small responsive item photo and concise name. Do not allow the image or counts to push the grid unnecessarily below the fold.
- Statistics as a compact text summary rather than multiple large cards. Stack only where needed.
- Token grid adapts to available width; use 5–7 columns only when cells remain at least 44 px square with spacing; otherwise reduce columns.
- Search and filters stack or scroll inside their own controls; never page-wide horizontal overflow.
- Sticky bottom booking summary/CTA only when useful, with safe-area padding; reserve bottom content space so no fields are hidden. Expand or navigate to member-name input before submission.
- Touch-friendly controls (44 px minimum target), clear focus, no hover-only interaction.
- Avoid extra modals or drawers for normal selection; simplify the mobile flow. Keep form fields accessible with the software keyboard open.
- Full-width confirmation receipt and WhatsApp retry action.

### 5.4 Admin desktop and mobile

- Use a light ice-blue/white admin portal with navy navigation, not a separate dark theme.
- Desktop: restrained sidebar or top navigation. Group functions into Overview, Draws, Bookings (including confirmations and members), Results, Reports and Settings (including activity logs). Preserve every functional route and admin permission in the PRD, but avoid an excessively long navigation menu.
- Mobile: compact top app bar with accessible drawer; a simple summary strip that wraps. No wall of metric cards or unnecessary charts.
- Use a clean data table on desktop and compact booking rows/cards or contained scroll areas on mobile. Never force the whole page to scroll sideways.
- Place approve/cancel actions together, use confirmation dialogs and an accessible bulk-selection bar.
- Campaign creation: simple vertical form, image preview, token count and publish button.
- Draw page: item image, eligibility summary and one primary Start Random Draw button. Reveal the saved winner with a simple number and name, optionally using a brief fade-in. No casino-style spinning, confetti or elaborate animation.

### 5.5 UX states and accessibility

Every data screen provides loading, error, empty, offline/reconnecting and success states. Disabled controls explain why when relevant. Use semantic HTML, labels, visible focus, keyboard navigation, ARIA live status when appropriate, reduced-motion support, and WCAG AA design contrast targets. Validate at 320, 360, 390, 768, 1024 and 1440 px. Avoid custom decorative copy that distracts from the booking flow.

## 6. System architecture

### 6.1 Components

- **Client:** Next.js React, TypeScript, Tailwind CSS, Lucide icons.
- **Application server:** Next.js App Router route handlers/server-side modules on Vercel; handles authorization, validation, booking, confirmations, export and draws.
- **Data:** Supabase PostgreSQL (constraints, transactions, RLS), Storage (images), Realtime (sanitized public token/campaign/result events).
- **WhatsApp:** regular click-to-chat deep link; manual sending only.
- **Deployment:** GitHub repository, Vercel application and Supabase project. Prototype costs can be zero only within valid free-tier terms and limits; Vercel Hobby is personal/non-commercial. Supabase free projects may pause when inactive; document setup and recovery. No promise of permanently free commercial hosting.

```mermaid
flowchart TB
    M[Member browser] --> UI[Next.js member UI]
    A[Admin browser] --> AU[Next.js admin UI]
    UI --> API[Next.js server API]
    AU --> API
    API --> AUTH[Guest and admin session validation]
    API --> DB[(Supabase PostgreSQL)]
    API --> ST[Supabase Storage]
    DB --> RT[Sanitized realtime events]
    RT --> UI
    RT --> AU
    UI --> WA[WhatsApp click-to-chat]
    AU --> WA
```

### 6.2 Data model

| Entity | Core fields and constraints |
|---|---|
| campaigns | id, name, image_key, description, token_count (1–2000), state, draw_date, mode, timestamps |
| tokens | id, campaign_id, number, effective status; UNIQUE(campaign_id, number); check number range |
| bookings | id, unique booking reference, campaign_id, guest_session_id, member name, normalized phone, timestamps |
| booking_tokens | id, booking_id, token_id, assignment state, expires_at, confirmed_at/by, release reason, timestamps; unique active assignment per token |
| draw_results | id, unique campaign_id, winner_token_id, eligible snapshot, candidate count, timestamp, public display name/consent |
| admin_users | id, salted credential hash, credential version, timestamps |
| admin_sessions | hashed session token, admin_id, expiry, revoked_at |
| member_sessions | hashed session token, self-reported number, expiry |
| settings | validated public and private configuration; secrets excluded from public reads |
| activity_logs | actor, action, entity, safe change details, timestamp |
| public_token_state | sanitized projection: campaign ID, number, effective status; no contact details |

Use foreign keys, UTC timestamps, transactional updates, state validation and indexes for campaign/number, status, expiration, booking reference and authorized search. Store historical assignment rows even after cancellation. Derive counts from authoritative records or maintain them transactionally. RLS and grants deny anonymous/private writes; public reads and realtime only contain safe projection data.

```mermaid
erDiagram
    CAMPAIGNS ||--o{ TOKENS : contains
    CAMPAIGNS ||--o{ BOOKINGS : receives
    BOOKINGS ||--o{ BOOKING_TOKENS : contains
    TOKENS ||--o{ BOOKING_TOKENS : assignment_history
    CAMPAIGNS ||--o| DRAW_RESULTS : finalizes
    TOKENS ||--o{ DRAW_RESULTS : winning_token
    MEMBER_SESSIONS ||--o{ BOOKINGS : creates
    ADMIN_USERS ||--o{ ADMIN_SESSIONS : authenticates
    ADMIN_USERS ||--o{ ACTIVITY_LOGS : performs
```

### 6.3 Transaction and concurrency design

- Use a shared transaction/state-locking strategy per campaign for allocation, cancellation, expiry, status changes, closing and draw finalization. Lock tokens in stable numeric order.
- On book: validate campaign open and active, release due expired rows, verify all requested slots available, create booking and assignments, update public projection and return receipt in one transaction.
- On approve: check active assignment, expiration and campaign not drawn, mark confirmed; never approve a replaced assignment.
- On cancel: only pending active assignment; mark cancelled and release in same transaction.
- On expiry: process only still-pending due assignment; preserve history.
- On draw: lock campaign, validate mode/state and unresolved reservations, obtain ordered candidate snapshot, uniformly choose securely, insert unique result and set drawn state atomically.
- Implement through transactional SQL functions or a server-only PostgreSQL transaction; do not simulate transactions using separate independent HTTP writes.
- Never publish private member data in realtime events. Re-fetch safe state after reconnect; reconcile stale selections.

### 6.4 Application routes

| Route | Purpose |
|---|---|
| / | Member entry |
| /booking | Active campaign and selection |
| /my-bookings | Guest-session bookings |
| /results | Public finalized results |
| /admin/login | Admin authentication |
| /admin/dashboard | Summary |
| /admin/campaigns | Draw creation, images and state |
| /admin/bookings | Token assignments and release |
| /admin/payments | Confirmations |
| /admin/members | Private member management |
| /admin/draw | Automatic random selection |
| /admin/reports | Copy/export/history |
| /admin/settings | Configuration |
| /admin/activity | Audit logs |
| /privacy and /terms | Plain-language policies appropriate to actual mode |

API groups: guest/admin session, public campaigns/tokens/results, booking creation and own-session status, admin campaign/image CRUD, status/cancellation, settings, exports and draw finalization. Use schema validation and meaningful HTTP errors (400, 401, 403, 409, etc.).

## 7. Security, privacy and reliability

- Server-side auth checks on every admin endpoint; no credential or service-role key in browser bundle.
- Strong salted hash (e.g., scrypt/Argon2id), opaque expiring sessions, hashed session tokens, Secure/HttpOnly/SameSite cookies in deployed HTTPS, CSRF/origin checks for mutations.
- Distributed/persistent rate limits rather than only in-memory state on serverless hosts.
- Limit name and text lengths; validate international numbers; sanitize filenames; verify image format/size rather than trusting extension.
- Least privilege and RLS; service role only on trusted server; no anonymous mutation privileges.
- Treat user-submitted data as text; parameterize DB queries; prevent CSV formula injection.
- Log audit metadata without logging raw credentials or exposing private phone numbers in public responses.
- Use a consent/retention policy suitable for deployment configuration.
- Demo/free mode securely enforced by backend; marker visible; no real payment collection.
- Restrict campaign mutations after final draw. Account for the fact that database owners retain infrastructure access; do not promise absolute tamper-proofing.

## 8. Acceptance criteria and verification

| Test | Expected result |
|---|---|
| No OTP | Valid number opens guest session; no SMS call |
| Phone privacy | New session using same number cannot see previous private bookings |
| Token limits | 1 and 2000 valid; 0, decimal, 2001 rejected server/database |
| Item image | Valid image preview/upload works; invalid/oversize image rejected |
| Concurrent booking | Two simultaneous attempts for same token: only one succeeds |
| Multi-token conflict | All-or-nothing reservation, no unintended partial booking |
| Pause/resume | Existing records unchanged; new requests rejected while paused |
| Manual cancellation | Pending token returns pale blue/available; history remains |
| Bulk release | Only selected eligible pending rows released |
| Confirmation | Verified status becomes bright green for all connected clients |
| Expiry | Due unpaid token is released even without browser countdown |
| Expiry vs approval | Race is resolved consistently; no stale approval |
| Guest vs admin | Unauthorized admin operations fail |
| Eligible draw | Uniform secure random winner chosen only from frozen eligible candidates |
| Repeated draw | Same stored result or conflict; no replacement |
| Empty draw | Zero eligible tokens rejected |
| Realtime privacy | No member contact data in public subscription |
| Responsive layout | No page-wide horizontal scroll at 320–1440 px |
| Touch accessibility | Primary controls/slots at least 44 px and usable by keyboard |
| Failure states | Offline/error/empty/loading displayed; retry is safe |
| CSV | Safe escaping and administrator-only access |

Run lint, TypeScript checks, unit tests, integration tests for database/concurrency, production build and browser verification on representative mobile/desktop sizes. Record unexecuted external-integration tests honestly if credentials are unavailable.

## 9. Delivery and setup

Deliver complete source code, migration SQL, seed data (fictitious members only), Storage configuration, access policies, environment template, README, test files, and deployment guide. Include instructions to create a Supabase project, apply migrations, create image storage, configure environment values, securely bootstrap admin, run locally, deploy to Vercel and verify two independent browser sessions.

Do not fabricate credentials or claim real backend tests without working database access. Provide a coherent demo mode with an explicit banner and clear limitations if environment keys are absent; production configuration must fail closed instead of quietly substituting local demo writes.

## 10. Agreed scope and suggested defaults

| Decision | Value |
|---|---|
| Brand | LuckySlot |
| Max tokens | 2000 per campaign |
| Item image/name | Required |
| Member OTP | Not required |
| WhatsApp | Organizer receives manually sent pre-filled booking message; admin can contact members |
| Unpaid cancellation | Admin can cancel/release individual or multiple unpaid tokens |
| Booking control | Open, pause, resume, close |
| Winner selection | Automatic only |
| Tech | Next.js + Supabase + Tailwind CSS; Vercel deployment target |
| Active campaigns | One at a time (recommended v1) |
| Image limit | 5 MB (recommended default) |
| Expiry | 30 minutes configurable/on-off (recommended default) |
| Page size | 100 tokens (recommended default) |
| Primary design | Simple premium navy/sky/ice/coral, original, mobile-first |

The suggested defaults are configurable or can be adjusted before implementation. The legal/hosting eligibility of real paid draws has not been verified; initial operation remains demo or legally permitted free-entry mode.
