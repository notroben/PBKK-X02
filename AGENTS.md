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
  in earlier chapters*. After any code change run `node check-anchors.mjs` there, and after each phase add the new phase's
  chapters and refresh the status text (end of its README), then rebuild with `build.ps1`. Do it in the same turn as the
  design-doc update.

## Working rules

- **Do not commit or push unless asked.** End a phase with a report and a one-line conventional-commit message
  (`feat: phase N ...`). If asked to commit, end the message with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- The author must be able to explain every line (design R2): prefer plain, readable code over clever code, and comment *why*.
- Do not reuse anything from PhotoJo (`D:\Projects\PhotoJo\...`): no code, data, prices, bank details, copy or `.env`.
  Seed and test data is fictional. Never touch PhotoJo's Supabase project.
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
  (`@nestjs/jwt@^11.0.2` was the fix). Still to come: `@nestjs/schedule`, `@nestjs/serve-static`, `nodemailer`, `multer`, `sharp`.
- **pnpm 12 fails an install while a dependency has an unreviewed build script** (`ERR_PNPM_IGNORED_BUILDS`). Decide with
  `pnpm approve-builds '!pkg'` and keep the result in `backend/pnpm-workspace.yaml`. Denied so far: `argon2`, `@scarf/scarf`,
  `@parcel/watcher`, `unrs-resolver`; all work.
- Frontend TypeScript is strict about syntax: no enums or constructor parameter properties (`erasableSyntaxOnly`), `import type`
  for types (`verbatimModuleSyntax`), explicit `.ts`/`.tsx` extensions in imports.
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
  `createLocation()` and `createSlot()` in `factories.ts`, `accessTokenFor()` / `logIn()` in `auth.ts`, `FakeClock`. Call
  `resetThrottle()` and `resetDatabase()` in `beforeEach`.
- **Orders do not exist before Phase 4, so the calendar's held counts come from `DateHolds`** (`availability/date-holds.ts`). A test
  binds `FakeDateHolds` (`createTestApp({ override: (b) => b.overrideProvider(DateHolds).useValue(holds) })`) to say "this day is
  held twice". Set the fake clock explicitly (`clock.set('2026-11-03T05:00:00Z')`): the window depends on today.
- **Settings are read once, when `AppModule` is first loaded**, so changing `process.env` inside a test is too late. A file that
  needs other settings imports `./helpers/short-booking-window` as its first import (see `booking-window-settings.e2e-spec.ts`);
  Jest gives each test file its own copy of the environment.
- **Adding a public route means adding it to `PUBLIC_ROUTES` in `test/access-control.e2e-spec.ts`**; that sweep fails on any
  route that is open without being listed, and on any `/staff` or `/admin` route a customer can reach.
- **A test is not trusted until it has failed.** After writing a security or concurrency test, break the code on purpose and
  confirm the test goes red, then restore it. Two HTTP requests sent together rarely overlap inside Postgres, so racing them does
  not prove a lock exists: hold a row lock from a second connection instead (see the "row lock" test in `auth.e2e-spec.ts`).
- Anything that touches login, cookies or the SPA's session also gets a real-browser check. Drive Chrome over the DevTools
  Protocol with a throw-away Node script (Node 22 has a global `WebSocket`; Chrome is at `C:\Program Files\Google\Chrome\Application\chrome.exe`;
  use a scratch `--user-data-dir`). Keep such scripts out of the repo. Afterwards delete the accounts, sessions and catalogue rows the
  check created in the dev database (tag them, e.g. `P2CHECK`, so one query finds them), stop the servers, and kill only the Chrome
  processes you started: the author's own browser may be open.
- Traps when scripting a browser: `POST /auth/login` allows 5 a minute per account, so log in through the API once and reuse the
  token (start the API with `THROTTLE_LIMIT=5000 node dist/main` to lift only the global limit). Waiting for the text `1 paket`
  also matches `21 paket`: wait for an element's exact text. Opening the same URL again keeps `history.state`, so a login page can
  send you back where the last redirect came from; start each login from the home page. In development React's StrictMode runs a
  page's first effect twice, so a page's first request is sent twice and the first is cancelled: count requests after a click,
  not after a page load.
- The API a browser check talks to can be started from `dist/` with one provider replaced, which is how `half` was seen in a
  browser before orders existed: build the app with `Test.createTestingModule({ imports: [AppModule] })`, `overrideProvider(DateHolds)`,
  `configureApp(app)` and `listen(3000)`.

## Demo data

`pnpm seed` creates admin, operator and two customers (password in the README), the demo catalogue (three services, nine
packages, four add-ons) and three cities (Surabaya runs two events a day, Sidoarjo and Malang one) with 25 Dec 2026 and 1 Jan 2027
closed in each. It is idempotent, never overwrites what an admin edited (a closed day an admin opened stays open), and refuses
`NODE_ENV=production`. Later phases add their seeds to `src/database/seeds/run-seed.ts`.

## Backlog for later phases (agent notes, not design)

- Phase 4 reads the catalogue to price an order. Keep `PricingModule` as pure functions that take catalogue rows, with no database
  access, and let `OrdersModule` load the rows (export what it needs from `CatalogueModule`). An order copies code, label and price.
- Phase 4 also owns three loose ends from Phase 3. (1) Bind `DateHolds` to a class that counts `orders WHERE holds_date` per
  `event_date` for a city and a date range (design §5.4), replace `NoDateHolds` in `AvailabilityModule`, and add an e2e that makes a
  real order hold a day and expects `half` / `full` over HTTP (the fake can stay for the pure state cases). (2) An order's
  `eventDate` must satisfy `isInWindow(date, availability.currentWindow())`; export `AvailabilityService` from its module and
  answer an out-of-window date with a stable code such as `DATE_OUT_OF_RANGE`. (3) The wizard's date step reuses `MonthGrid`:
  add `selected` / `onSelect`, keep `full` and unlisted days disabled, and make `kota` / `bulan` drive it as they drive
  `/ketersediaan`.
- Phase 5's date claim is the recipe in design §5.4: `INSERT … ON CONFLICT DO NOTHING` into `availability_slots`, then
  `findOne(…, { lock: { mode: 'pessimistic_write' } })` on that row, then count. `UNIQUE (location_id, date)` is what makes the
  upsert safe. Nothing for it exists in `AvailabilityModule` yet; the spike in `test/spikes/` shows the shape.
- Phase 6 items 5 and 8 (staff calendar, cities admin) extend `AvailabilityService` / `LocationsService`. A city's slots cascade on
  delete; `IN_USE` for a city comes from the orders' foreign key, so it needs no check of its own.
- Service images (Should, Phase 6 item 7) need `files` and `service_images`, multer, and `sharp` (check `pnpm view sharp type exports`
  first). Helmet sends `Cross-Origin-Resource-Policy: same-origin`; relax it for the public image route only.
- Per-route throttles still to add with `@Throttle` (design §6.5): quote 60/min, create order 10/h per user, proof upload 10/h
  per user. Per-user limits need a `getTracker` that reads the user id.
- Admin pages are in the main bundle, not lazy-loaded. Fine at this size; split by route if the bundle grows.
- Phase 4 introduces the email outbox; Phase 6 adds a refresh-token cleanup job and `invited` status if U-19 is built.
- A failed auto-login right after a successful registration shows the login error although the account exists (rare); revisit
  if it ever shows up in the demo.
