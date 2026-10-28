# AGENTS.md

Notes for AI agents working in this repository. Humans read `TECHNICAL_DESIGN.md` (what and why) and `README.md` (how to
run it). This file holds only what an agent needs to work safely and quickly, and it must not duplicate those two.

## Where things live

- **`TECHNICAL_DESIGN.md`** is the contract: scope, decisions (§1.2, D1–D16), schema, rules, roadmap (§11). Read the
  relevant section before building a phase. It is also the author's study material for the demo video, so it describes *what
  was built and why*, never how an agent worked.
- **This file** is the home for working notes, tooling traps and the agent backlog. If a fact only helps whoever edits the
  code, it goes here, not in the design doc.
- After each phase, update the design doc's as-built sections in the same turn (version, status, roadmap row, risks, open
  decisions). Unbuilt Should/Could stories are removed from the final doc (§2.1).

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

## Conventions

- **Closed by default.** `JwtAuthGuard` is global; a public route needs `@Public()`. A route is limited to roles with `@Roles()`;
  `/staff/**` is operator + admin, `/admin/**` is admin. Ownership checks live in services, not guards (design §6.3).
- API errors are `AppException(code, message, status, details?)`. `code` is stable and SCREAMING_SNAKE; the UI turns it into
  Bahasa in `frontend/src/i18n/errors.ts` + `id.ts`. All UI text goes in `frontend/src/i18n/id.ts`, informal "kamu".
- Never call `new Date()` in business code: inject `Clock`. Money is integer rupiah. Business dates are WIB (helper not built yet).
- DTOs go through the global `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`); the client never sends `role`, `status`
  or a price. Free text uses `@CleanText()`; emails `@NormaliseEmail()`; phones `@NormaliseWhatsapp()` + `@IsWhatsapp()`.
- Responses are built field by field (`UserProfileDto.from`), never by returning an entity. `password_hash` is `select: false`.
- Entities are `*.entity.ts` (picked up by glob). Columns are camelCase in TypeScript and snake_case in the database. Schema changes
  only through migrations. TypeORM cannot declare expression indexes: write them by hand and mark the entity `synchronize: false`.
  After `migration:run`, `migration:generate` must report *no changes*.

## Testing practice

- One `*.e2e-spec.ts` per feature, built on `test/helpers/`: `createTestApp()` (returns `app`, `dataSource`, `clock`,
  `resetThrottle`), `resetDatabase()`, `createUser()` in `factories.ts`, `accessTokenFor()` / `logIn()` in `auth.ts`,
  `FakeClock`. Call `resetThrottle()` and `resetDatabase()` in `beforeEach`.
- **Adding a public route means adding it to `PUBLIC_ROUTES` in `test/access-control.e2e-spec.ts`**; that sweep fails on any
  route that is open without being listed, and on any `/staff` or `/admin` route a customer can reach.
- **A test is not trusted until it has failed.** After writing a security or concurrency test, break the code on purpose and
  confirm the test goes red, then restore it. Two HTTP requests sent together rarely overlap inside Postgres, so racing them does
  not prove a lock exists: hold a row lock from a second connection instead (see the "row lock" test in `auth.e2e-spec.ts`).
- Anything that touches login, cookies or the SPA's session also gets a real-browser check. Drive Chrome over the DevTools
  Protocol with a throw-away Node script (Node 22 has a global `WebSocket`; Chrome is at `C:\Program Files\Google\Chrome\Application\chrome.exe`;
  use a scratch `--user-data-dir`). Keep such scripts out of the repo. Afterwards delete the accounts and sessions the check created in
  the dev database, stop the servers, and kill only the Chrome processes you started: the author's own browser may be open.

## Demo data

`pnpm seed` creates admin, operator and two customers (password in the README). It is idempotent and refuses `NODE_ENV=production`.
Later phases add their seeds to `src/database/seeds/run-seed.ts` (catalogue, cities).

## Backlog for later phases (agent notes, not design)

- Phase 2: Helmet sends `Cross-Origin-Resource-Policy: same-origin`; relax it for the public service-image route. Add catalogue
  factories next to `createUser`. First real `/admin/**` routes arrive: confirm the access sweep covers them.
- Per-route throttles still to add with `@Throttle` (design §6.5): quote 60/min, create order 10/h per user, proof upload 10/h
  per user. Per-user limits need a `getTracker` that reads the user id.
- Phase 4 introduces the email outbox; Phase 6 adds a refresh-token cleanup job and `invited` status if U-19 is built.
- A failed auto-login right after a successful registration shows the login error although the account exists (rare); revisit
  if it ever shows up in the demo.
