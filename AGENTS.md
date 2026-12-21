# AGENTS.md

Notes for AI agents working in this repository. Humans read `TECHNICAL_DESIGN.md` (what and why) and `README.md` (how to
run it). This file holds only what an agent needs to work safely and quickly, and it must not duplicate those two.

## Where things live

- **`TECHNICAL_DESIGN.md`** is the contract: scope, decisions (§1.2, D1–D17), schema, rules, roadmap (§11). Read the
  relevant section before building a phase. It is also the author's study material for the demo video, so it describes *what
  was built and why*, never how an agent worked.
- **This file** is the home for working notes, tooling traps and the agent backlog. If a fact only helps whoever edits the
  code, it goes here, not in the design doc.
- After each phase, update the design doc's as-built sections in the same turn (version, status, roadmap row, risks, open
  decisions). Unbuilt Should/Could stories are removed from the final doc (§2.1).
- **The study cheatsheet** is a Typst document outside this repo, in `..\X02-cheatsheet` (author's own request; its `README.md`
  has the full checklist). It reads code excerpts straight from this repo by line number, so *editing an old file moves lines
  in earlier chapters*. After any code change run `node check-anchors.mjs` there (`node shift-anchors.mjs <chapter>` fixes excerpts whose code only moved), and after each phase add the new phase's
  chapters and refresh the status text (end of its README), then rebuild with `build.ps1`. Do it in the same turn as the
  design-doc update. Its **Part V** (Indonesian, `chapters/v1…v5`) is the video guide the author reads first: after a phase,
  check its demo script (screens, labels, accounts) and its concept chapter still match the app. It names files and functions,
  never line numbers.

## Working rules

- **Do not commit or push unless asked.** End a phase with a report and a one-line conventional-commit message
  (`feat: phase N ...`). If asked to commit, end the message with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- The author must understand the concepts well enough to explain them in the video (design R2; the professor said on 2026-11-24 that every line need not be explained, only what needs explaining, with real understanding). Prefer plain, readable code over clever code, and comment *why*.
- Do not reuse anything from PhotoJo (`D:\Projects\PhotoJo\...`): no code, client data, bank details, copy or `.env`.
  Never touch PhotoJo's Supabase project. **One exception, by the author's own instruction (2026-11-16, design O22):** the demo
  catalogue (`seed-catalogue.ts`) follows PhotoJo's *public* service page, https://www.photojo.id/service: service names, tiers,
  durations, prices and add-on rules. Descriptions are written fresh, and the page's fourth service (Photobox, sold per day) is left
  out because an order is one event date. Everything else in the seed and in tests is fictional.
- **The seed never changes a row that exists.** After editing `seed-catalogue.ts`, the dev database still holds the old rows:
  delete them by hand (packages first, then services, whose add-on rules cascade, then add-ons: the foreign keys are RESTRICT),
  then run `pnpm seed`. Existing orders are not affected (they hold copies of what was bought), but they would still name the old
  packages, so a demo database is cleaner without them.
- Tests run only against `fotompel_test` (the `db-test` container, port 5434). `validateEnv` and `test/global-setup.ts`
  refuse any other name. Never point anything at the dev database to "see if it works".
- Stop and ask only when a decision is the author's to make; otherwise pick the design doc's recommended default (D3).

## Commands

Windows 11. Git Bash and PowerShell both work; PowerShell strips double quotes from native arguments (pipe SQL through
stdin instead) and shows pnpm's stderr progress as an error even on exit 0. Check the exit code.

```
docker compose up -d                        # db :5433, db-test :5434, mailpit :1025/:8025 (repo root)
cd backend:  pnpm lint | lint:fix | typecheck | build | test | test:e2e | test:cov | seed
             pnpm migration:generate src/database/migrations/<Name> | migration:run | migration:revert
             pnpm test:e2e --testPathPatterns "<regex>" -t "<test name>"     # Jest 30 spelling
cd frontend: pnpm lint | build | dev        # Vite on :5173, API on :3000
```

Before reporting a phase done: backend `lint`, `typecheck`, `build`, `test:cov` (global gate 70 %, currently ~99 %) and
frontend `lint`, `build`. `pnpm typecheck` matters: Jest does not type-check. Run `lint:fix` after generating a migration or
writing a long line; the lint config includes Prettier.

## Dependencies and tooling traps

- **Backend is NestJS 11 + Jest 30 + TypeORM 0.3, CommonJS.** Jest cannot load ESM-only packages, and `@nestjs/*` major 12 is
  ESM-only. Before any `pnpm add` in `backend/`, check `pnpm view <pkg> type exports` and install the CommonJS line
  (`@nestjs/jwt@^11.0.2` was the fix). Phase 4 did this for `@nestjs/schedule` (`^6.1.3`: version 12 is ESM-only), `nodemailer` (10 has a `require` build, with `@types/nodemailer`) and `handlebars` (4, plain CommonJS). Phase 5 needed no new runtime package for uploads: `@nestjs/platform-express` already bundles `multer` (2.x, CommonJS), so only `@types/multer` was added (dev). Still to come: `@nestjs/serve-static` and `sharp` (service images, Phase 6).
- **pnpm 12 fails an install while a dependency has an unreviewed build script** (`ERR_PNPM_IGNORED_BUILDS`). Decide with
  `pnpm approve-builds '!pkg'` and keep the result in `backend/pnpm-workspace.yaml`. Denied so far: `argon2`, `@scarf/scarf`,
  `@parcel/watcher`, `unrs-resolver`; all work.
- Frontend TypeScript is strict about syntax: no enums or constructor parameter properties (`erasableSyntaxOnly`), `import type`
  for types (`verbatimModuleSyntax`), explicit `.ts`/`.tsx` extensions in imports.
- **Handlebars templates are assets, not TypeScript**: `nest-cli.json` copies `**/*.hbs` into `dist/` (and watches them). A new template is three files in `src/mail/templates/` (`<name>.subject.hbs`, `.html.hbs`, `.txt.hbs`), a name in `EMAIL_TEMPLATES` and its data in `EmailPayloads` (`mail/mail.types.ts`). Templates compile in strict mode at start-up, so a typo stops the app.
- UUID keys use `gen_random_uuid()`; keep `uuidExtension: 'pgcrypto'` and `installExtensions: false` (D12).
- Transactions that claim a date stay at `READ COMMITTED` (D13). `REPEATABLE READ` silently oversells.
- Frontend lint (`oxlint`) enforces React's rules and is clean today; keep it clean. Calling `setState` inside an effect and
  incomplete dependency lists are warnings: use `useAsync` (load data) and `useDebouncedDraft` (search boxes) in `src/lib/`, which
  already solve both, and "adjust state while rendering" (see `AddonRulesSection`) to follow a changed prop.
- The accent colour is theme tokens in `frontend/src/index.css` (D17). Write `bg-accent`, `text-accent`, `hover:bg-accent-hover`,
  never a colour name such as `amber`. Buttons: `Button` (`variant`, `size`, `wide`), `ButtonLink` and `TextLink`; their styles are
  in `buttonStyles.ts`. The one exception is the calendar's state colours (free, part-taken, gone): they carry meaning and not
  branding, and live in the `LOOK` table in `components/MonthGrid.tsx`.

## Conventions

- **Closed by default.** `JwtAuthGuard` is global; a public route needs `@Public()`. A route is limited to roles with `@Roles()`;
  `/staff/**` is operator + admin, `/admin/**` is admin. Ownership checks live in services, not guards (design §6.3).
- API errors are `AppException(code, message, status, details?)`. `code` is stable and SCREAMING_SNAKE; the UI turns it into
  Bahasa in `frontend/src/i18n/errors.ts` + `id.ts`. All UI text goes in `frontend/src/i18n/id.ts`, informal "kamu".
- Never call `new Date()` in business code: inject `Clock`. Money is integer rupiah. Business dates are WIB and are text
  (`2026-11-04`), never a `Date` in the server's time zone: use `todayWib(clock.now())`, `addDays()` and `datesOfMonth()` from
  `common/utils/wib-time.ts`. Which event dates can be booked is `bookingWindow()` in `availability/booking-window.ts`.
- DTOs go through the global `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`); the client never sends `role`, `status`
  or a price. Free text uses `@CleanText()`; emails `@NormaliseEmail()`; phones `@NormaliseWhatsapp()` + `@IsWhatsapp()`.
- Responses are built field by field (`UserProfileDto.from`), never by returning an entity. `password_hash` is `select: false`.
- **Optional body fields use `@MayBeOmitted()`, not `@IsOptional()`.** `@IsOptional()` lets `null` through to the database, where a
  NOT NULL column turns it into a `500`. Only a nullable column (`maxQty`) may use `@IsOptional()`. Query DTOs may use it, since a
  query string cannot carry `null`. A PATCH applies `onlyDefined(dto)`: the DTO instance has every declared field, `undefined` when
  the request left it out.
- **Lists:** extend `PaginationQueryDto`, answer `paginated(data, total, query)`, document with `@ApiPaginatedResponse(Dto)`. Every
  `ORDER BY` ends with the row's id, or two rows with equal keys can swap between pages. Put search text through `escapeLike()`.
- **Let the database refuse, then translate.** Unique indexes and foreign keys are named, and a service catches the violation
  (`isUniqueViolation(error, NAME)`, `isForeignKeyViolation(error)`) and throws the `AppException` (`SLUG_TAKEN`, `IN_USE`). A
  look-before-you-leap check is wrong under concurrency. Delete rules are in design §4.3 (RESTRICT means `IN_USE`).
- Money is a `bigint` column with `rupiahColumn` (the driver returns bigints as strings) and `MAX_PRICE` bounds it on input.
- Frontend: a page loads data with `useAsync(load, key)` (the key names the request) and shows `LoadError` when it fails; an admin
  form reads the API's refusals with `problemsFrom` and clears a field's complaint when it is typed in (`withoutField`). A message
  for a field goes in `id.errors.fields[field][code]`, or in `id.errors.anyField[code]` when any field may break that rule.
- Entities are `*.entity.ts` (picked up by glob). Columns are camelCase in TypeScript and snake_case in the database. Schema changes
  only through migrations. TypeORM cannot declare expression indexes: write them by hand and mark the entity `synchronize: false`.
  After `migration:run`, `migration:generate` must report *no changes*.

## Testing practice

- One `*.e2e-spec.ts` per feature, built on `test/helpers/`: `createTestApp()` (returns `app`, `dataSource`, `clock`,
  `resetThrottle`), `resetDatabase()`, `createUser()`, `createService()`, `createPackage()`, `createAddon()`, `offerAddon()`,
  `createLocation()`, `createSlot()` and `createOrder()` in `factories.ts`, `createShop()` / `orderBody()` / `quoteBody()` in `shop.ts` (a service, two packages, three add-ons and a city, and a valid request body), `countRows()` / `orderTableCounts()` in `database.ts`, `accessTokenFor()` / `logIn()` in `auth.ts`, `FakeClock`. Call
  `resetThrottle()`, `mail.reset()` and `resetDatabase()` in `beforeEach`. `createTestApp()` always binds `FakeMailTransport` (returned as `mail`: `sent`, `attempts`, `failNext(n)`), so no test can reach SMTP.
- **The calendar's held counts come from `DateHolds`**, bound to `OrderDateHolds` (real orders) since Phase 4; `availability-orders.e2e-spec.ts` uses real ones (`createOrder(…, { holdsDate: true, amountPaid: 500_000 })`; the database refuses `holdsDate` without the deposit paid). A test that wants a day held without arranging orders
  binds `FakeDateHolds` (`createTestApp({ override: (b) => b.overrideProvider(DateHolds).useValue(holds) })`) to say "this day is
  held twice". Set the fake clock explicitly (`clock.set('2026-11-03T05:00:00Z')`): the window depends on today.
- **Settings are read once, when `AppModule` is first loaded**, so changing `process.env` inside a test is too late. A file that
  needs other settings imports `./helpers/short-booking-window` as its first import (see `booking-window-settings.e2e-spec.ts`);
  Jest gives each test file its own copy of the environment.
- **Time in a test has two clocks.** `FakeClock` is what the application believes; PostgreSQL's `now()` is the real one. A raw `INSERT` that leaves a time column to its default (`next_attempt_at`, `created_at`) gets the real now, which is *later* than a fake clock set in the past, so the row is not yet due. Give the time explicitly. The application writes `orders.created_at`, `invoices.issued_at` and the outbox's `next_attempt_at` from the `Clock` for this reason.
- **Lint wants `dataSource.query<T[]>(…)`, not `(await dataSource.query(…)) as T[]`** (`no-unnecessary-type-assertion`, not auto-fixable); `countRows()` covers the common case.
- **Adding a public route means adding it to `PUBLIC_ROUTES` in `test/access-control.e2e-spec.ts`**; that sweep fails on any
  route that is open without being listed, and on any `/staff` or `/admin` route a customer can reach.
- **Phase 5 helpers and traps.** `test/helpers/payments.ts`: `placeOrder` (through the API: `settle` issues `/02`, and `invoices_payment_chk` refuses a payment invoice number 1, so an order made with `createOrder` and no opening invoice cannot be settled), `uploadProof`, `recordPayment`, `approvePayment`, `rejectPayment`, `orderWithProof`, real file signatures (`pngFile()`, `pdfFile()` …), `resetStorage()` and `storedFiles()` (call the first in `beforeEach`: `STORAGE_DIR` is a temp folder set in `test/env.ts`). Place both orders **before** the first approval locks the day: a full day cannot be ordered (`DATE_UNAVAILABLE`). `clock.advanceMs(n)` moves the fake clock by milliseconds (`advance('15m')` takes a duration string). `dataSource.query` returns a `date` column as a JS `Date`: select `to_char(col, 'YYYY-MM-DD')`. A raw `createOrder` row gets the real `now()` as `created_at`, which the payment-day rule compares with: set `createdAt`.
- **Lock tests hold a row from a second connection** (`dataSource.createQueryRunner()`, `startTransaction`, `SELECT … FOR UPDATE`), start the request without awaiting it, wait 300 ms and assert it has not answered, change the world, commit, and assert what the request then sees (`concurrency.e2e-spec.ts`, `orders-cancel.e2e-spec.ts`). Requests run together (`Promise.all`) are repeated over fresh days, since one run proves little. Queries inside a transaction must run one after another: `Promise.all` on a transaction's manager triggers pg's "already executing a query" warning.
- **A test is not trusted until it has failed.** After writing a security or concurrency test, break the code on purpose and
  confirm the test goes red, then restore it. Two HTTP requests sent together rarely overlap inside Postgres, so racing them does
  not prove a lock exists: hold a row lock from a second connection instead (see the "row lock" test in `auth.e2e-spec.ts`).
- Anything that touches login, cookies or the SPA's session also gets a real-browser check. Drive Chrome over the DevTools
  Protocol with a throw-away Node script (Node 22 has a global `WebSocket`; Chrome is at `C:\Program Files\Google\Chrome\Application\chrome.exe`;
  use a scratch `--user-data-dir`). Keep such scripts out of the repo. The Phase 4 check (a booking, the email in Mailpit, three roles, 390 px) tagged everything it created `P4CHECK`, deleted it afterwards in the database and in Mailpit (`DELETE /api/v1/search?query=P4CHECK`), and put `order_code_seq` back with `setval`, so the author's first real order is still `FM-2026-0001`. Afterwards delete the accounts, sessions and catalogue rows the
  check created in the dev database (tag them, e.g. `P2CHECK`, so one query finds them), stop the servers, and kill only the Chrome
  processes you started: the author's own browser may be open.
- Traps when scripting a browser: `POST /auth/login` allows 5 a minute per account, so log in through the API once and reuse the
  token (start the API with `THROTTLE_LIMIT=5000 node dist/main` to lift only the global limit). Waiting for the text `1 paket`
  also matches `21 paket`: wait for an element's exact text. Opening the same URL again keeps `history.state`, so a login page can
  send you back where the last redirect came from; start each login from the home page. In development React's StrictMode runs a
  page's first effect twice, so a page's first request is sent twice and the first is cancelled: count requests after a click,
  not after a page load.
- More browser-script traps from Phase 4: a page's own data can arrive after the page's first text (the confirmation box shows the code, then the bank details a request later), so wait for the exact text before asserting; a button that is disabled while a price loads ignores a click, so wait for it to be enabled; `history.state` survives a reload, so a "just placed" box driven by `location.state` shows again after refreshing that page; a worker with a 30 s timer means an email check must poll Mailpit for up to a minute.
- **A mutation runner** (break one line, run the matching specs, restore, verify by hash) is how a test is shown to be able to fail. If it spawns jest through a shell, quote the test-path pattern: an unquoted `a|b` is a pipe, and the run silently tests nothing. A mutation that is *equivalent* (the line was redundant) passes by design: pick another.
- The API a browser check talks to can be started from `dist/` with one provider replaced, which is how `half` was seen in a
  browser before orders existed: build the app with `Test.createTestingModule({ imports: [AppModule] })`, `overrideProvider(DateHolds)`,
  `configureApp(app)` and `listen(3000)`.

## Demo data

`pnpm seed` creates admin, operator and two customers (password in the README), the demo catalogue (three services, nine
packages, four add-ons; it follows PhotoJo's public service page, see the rule above and design O22) and three cities (Surabaya runs two events a day, Sidoarjo and Malang one) with 25 Dec 2026 and 1 Jan 2027
closed in each. It is idempotent, never overwrites what an admin edited (a closed day an admin opened stays open), and refuses
`NODE_ENV=production`. It creates no orders: an order is placed through the wizard (or the API), which is part of what the demo shows. Later phases add their seeds to `src/database/seeds/run-seed.ts`.

## Submission state (Phase 8, 2026-12-08)

- **Code freeze.** Phase 8's code and documents are done; only the video, `youtube.link` and the upload remain, all the author's. No
  new features. The stories listed below as not built are not coming; `TECHNICAL_DESIGN.md` v1.0 no longer mentions them.
- **Hostile input:** `test/hardening.e2e-spec.ts` sweeps every documented route; a new route is covered by itself. A NUL byte reaching
  PostgreSQL is translated to `400` in the error filter; `NestingLimitPipe` bounds body depth (NestJS's validator is recursive).
- **Packaging dry run** (repeat after any late change): stop the author's containers, build the zip from a temporary git index
  (`GIT_INDEX_FILE` copy, `git add -A`, `git write-tree`, `git archive`), unpack into a short path (Windows path limit), run
  `docker compose -p fotompel-dryrun up -d`, follow the README, then `down -v` **with the same `-p`** and start theirs again.
- `pnpm audit` leaves only moderate `glob`/`minimatch` advisories under TypeORM (not reachable by a request).

## Backlog for later phases (agent notes, not design)

- **Money and the date change in one class.** `PaymentSettlement.settle` counts a payment and `reverse` takes it back (void);
  every caller must already hold the order row (`PaymentsService.lockOrder` / `lockPayment`, then the day's row inside
  `DateClaims.claim`: order first, then day, always). Payments are voided newest first (design O24); relaxing that means voiding or
  re-issuing the newer invoices too. A staff decision that leaves an order unpaid must go through `extendedDeadline` (O25).
- **Expiry is built** (`OrderExpiryService`, every minute). Starting the API against a database with old unpaid orders expires them:
  run browser checks against a scratch database (create one in the `db-test` container, `DATABASE_URL` + `STORAGE_DIR`
  overrides, `migration:run`, `seed`, then `node dist/main`), not the author's dev data. **Housekeeping** (not built) could delete
  files nothing points at: `files` rows with no `payments.proof_file_id`.
- **Changing an enum that a `CHECK` or partial index mentions:** `migration:generate` writes a migration that fails half way.
  Drop those constraints and the index around the type change and recreate them (see `AddPaymentVoidAndOrderExpiry`), then run,
  revert and run it on a scratch database that holds rows.
- **Staff cancel, extend, reactivate** (U-14, not built) extend `OrdersService` and must take the order lock like the customer's cancel
  does. Reactivating an expired order also needs the `order-expired:<order id>` dedupe key to allow a second email. A staff cancel
  of a partly paid order keeps `holds_date`/`amount_paid` rules in view: the `cancelled` CHECK only ties the label to
  `cancelled_at`, and there are no refunds (design §2.2).
- **Another email** is the same recipe as the three of Phase 5: the template files, the name in `EMAIL_TEMPLATES`, the payload in `EmailPayloads`, `outbox.enqueue(manager, …)` inside the transaction, a `dedupe_key`.
- The staff area is `/staf` (orders), `/staf/pesanan/:orderId` and `/staf/pembayaran` (the verification queue); all under `RequireRole`. `OrderPage` serves customers and staff, and `PaymentsSection` shows the upload form to a customer and the "record a payment" form to staff.
- Phase 6 items 5 and 8 (staff calendar, cities admin) extend `AvailabilityService` / `LocationsService`. A city's slots cascade on
  delete; `IN_USE` for a city comes from the orders' foreign key, so it needs no check of its own. A blocked day makes a payment that would lock it fail with `DATE_CLOSED`.
- Service images (Should, Phase 6 item 7) reuse `FilesModule` (`FilesService.savePrivate` writes under `private/`; images need a `public/` variant, a `service_images` table, `@nestjs/serve-static` and `sharp`: check `pnpm view sharp type exports`
  first). Helmet sends `Cross-Origin-Resource-Policy: same-origin`; relax it for the public image route only. (It does not affect the proof: the web app fetches it with `fetch` and CORS, not an `<img src>` to the API.)
- Per-route throttles (design §6.5): login, register and quote are `@Throttle` (per address); the order limit and the proof upload's
  ten an hour are counted in the database. Forgot-password (5/h) comes only with U-02.
- **The artwork is in** (22 Dec 2026): `ASSETS.md` says which slot has what. The author's Figma exports are PNG at 1×, so the
  pictures are lossless WebP in `frontend/public/art/` and the wordmark/favicon stay PNG (tracing 1× PNGs into SVG would only make
  them worse). `Logo` shows the wordmark alone; `ServiceThumb` loads `art/services/<slug>.webp` and falls back to a letter when the
  file is missing (a service added by an admin); `EmptyState` is the empty list (catalogue, *Pesanan saya*, staff orders). The
  originals stay in `frontend/public/png-assets/`, which Vite copies into `dist/`: do not commit it or ship it (move it out of
  `public/` if it is ever kept). Tompel for `done`/`forbidden`/`expired`/`placed`/`hero`/`loading` and the cursor kit were
  never drawn: those screens stay text-only.
- Admin pages are in the main bundle, not lazy-loaded. Fine at this size; split by route if the bundle grows.
- Both timers live in `TasksService` (outbox 30 s, expiry 60 s). A refresh-token cleanup and balance reminders are not built; an
  `invited` user status only with U-19. A job takes a Postgres advisory lock only if row locks cannot protect it.
- `MonthGrid`, `MonthNav`, `useAsync`, `useDebouncedDraft`, `problemsFrom` and `formatRupiah` / `formatDate` (`lib/dates.ts`) are the shared pieces; the booking wizard lives in `src/booking/` (draft in `sessionStorage`, one component per step) and `pages/BookingPage.tsx`.
- A failed auto-login right after a successful registration shows the login error although the account exists (rare); revisit
  if it ever shows up in the demo.
