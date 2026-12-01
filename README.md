# FotoMpel

Event-service booking platform: customers book a photobooth (or video booth) for a date and a city,
pay a deposit or in full, and receive numbered invoices; staff verify payments and run the calendar.
Final Project (X02) for *Pemrograman Berbasis Kerangka Kerja*.

- **Backend:** NestJS 11, TypeScript, PostgreSQL (TypeORM), tested with Jest and Supertest
- **Frontend:** React, Vite, Tailwind CSS (the UI is in Bahasa Indonesia)
- **Design and decisions:** [TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md)

## Prerequisites

- Node.js 22 or newer
- pnpm 12 (the version pinned in each `package.json`)
- Docker Desktop

## Run it

```bash
# 1. PostgreSQL (dev and test) and Mailpit, from the repository root
docker compose up -d

# 2. Backend
cd backend
pnpm install
cp .env.example .env
#    Open .env and fill in JWT_SECRET (at least 32 characters, never committed).
#    This prints a good one:
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
pnpm migration:run
pnpm seed               # the demo accounts, catalogue and cities below; safe to run again
pnpm start:dev          # API: http://localhost:3000/api/v1   docs: http://localhost:3000/api/docs

# 3. Frontend (second terminal)
cd frontend
pnpm install
pnpm dev                # http://localhost:5173
```

| Service | Address |
|---|---|
| Frontend | http://localhost:5173 |
| API | http://localhost:3000/api/v1 |
| Swagger UI | http://localhost:3000/api/docs |
| Mailpit (every email the API sends) | http://localhost:8025 |
| PostgreSQL, development | `localhost:5433`, database `fotompel` |
| PostgreSQL, test (in memory) | `localhost:5434`, database `fotompel_test` |

## Demo accounts

`pnpm seed` creates these (fictional people). They all share one password, **`Tompel-2026-demo`**, which is public on
purpose: the accounts exist only on a developer's machine, and the seed refuses to run when `NODE_ENV=production`.

| Role | Email | What it can do |
|---|---|---|
| admin | `admin@fotompel.test` | everything staff can, plus the admin-only actions, such as managing the catalogue |
| operator | `operator@fotompel.test` | day-to-day staff work; refused (`403`) on admin-only routes |
| customer | `budi@example.com`, `sari@example.com` | book and pay; refused (`403`) on `/staff` and `/admin` routes |

To try the API by hand, open Swagger UI, call `POST /auth/login`, copy the `accessToken` and press **Authorize**.

## What to look at

`pnpm seed` also creates a demo catalogue that follows the public service page of the business this project is made for: three
services (Photobooth Event, Videobooth 360, iPadbooth Event) with three tiers each (Classic 2 hours, Moderate 3, Ultimate 4), and
four add-ons (projector, extra hours, keychain, magnet); and three cities (Surabaya, which can run two events a day, Sidoarjo and
Malang, one each). Updating from an earlier phase? Run `pnpm migration:run` and `pnpm seed` again. The seed never changes rows that
already exist, so a database that still holds the first demo catalogue (Photobooth Klasik, Video Booth 360°, GIF Booth) keeps it
until those rows are deleted by hand.

| Screen | Address | Who |
|---|---|---|
| Home, with the services | http://localhost:5173/ | anyone |
| Catalogue: search, filter by service, duration and price, sort, pages | http://localhost:5173/katalog | anyone |
| One service: its packages and the add-ons it offers | http://localhost:5173/layanan/photobooth-event | anyone |
| Calendar: pick a city and step through the months to see which dates are free | http://localhost:5173/ketersediaan | anyone |
| Catalogue admin: services, packages, add-ons and which service offers which | http://localhost:5173/admin/katalog | admin only |
| Register and log in | http://localhost:5173/daftar · /masuk | anyone |
| **Booking wizard**: package and add-ons, city and date, payment and contact, review. The price shown is always the server's | http://localhost:5173/pesan | a customer |
| My orders: filter by status and event date, find by part of the code, pages | http://localhost:5173/pesanan | a customer |
| One order: a "how to pay" box right after placing it, **the payments with an upload form for the proof** (an admin can also void a payment recorded in error), a cancel button while nothing is paid, and its invoices (one for each payment, the last marked LUNAS), ready to print or save as PDF | http://localhost:5173/pesanan/… · /faktur/… | the customer whose it is, and staff |
| Every order: search by code, name or WhatsApp number; filter by status, city, event dates and "not yet paid"; sort; pages | http://localhost:5173/staf | operator or admin |
| **Verification queue**: the proofs customers uploaded, to view, approve or reject (with a reason). Approving one that reaches the deposit locks the date | http://localhost:5173/staf/pembayaran | operator or admin |

Try it: log in as `budi@example.com`, open a service and press **Pesan paket ini**, go through the four steps, and place the
order. You get an order code, an invoice (`FM/2026/0001/01`) and, within 30 seconds, the "order created" email in Mailpit
(http://localhost:8025): the API only writes the email to an outbox, and a worker sends it. Then log in as
`operator@fotompel.test` and find the order in `/staf`.

**Paying and locking a date.** As Budi, open the order and, under *Riwayat pembayaran*, upload any photo or PDF as the proof of a
transfer of Rp 500.000 (the deposit). Staff are emailed (Mailpit again). Log in as the operator, open **Verifikasi bayar**, look at the
proof and press **Setujui**. The payment counts, the order becomes *Dibayar sebagian*, an invoice `FM/2026/0001/02` appears, Budi gets a
"payment approved" email, and the date is **locked**: in the calendar it is now *penuh* (or *sebagian*, in Surabaya, which runs two
events a day). Try the race yourself: place two orders for the same day as two customers, upload a proof for each, and approve both: the
second approval is refused (`DATE_TAKEN`) and nothing about that order changes. Pay the rest and the last invoice is marked **LUNAS**.

**Voiding a payment.** Log in as `admin@fotompel.test`, open an order that has an accepted payment and press **Batalkan pembayaran ini**
on the newest one, with a reason. The money no longer counts, that payment's invoice is stamped **BATAL**, and the date is released if
less than the deposit is left. Operators are refused (`403`). Payments are voided newest first, so every invoice that stays valid is true.

**Expiry.** An order with nothing paid and no proof waiting expires `ORDER_VALID_HOURS` (48) after it was placed; the API checks every
minute and emails the customer. To see it without waiting, move one order's deadline into the past (change the order code), then wait a
minute:

```bash
docker compose exec db psql -U fotompel -d fotompel -c "UPDATE orders SET expires_at = now() - interval '1 minute' WHERE code = 'FM-2026-0001'"
```

The first time the API starts after this was added, any older unpaid orders in your database expire within a minute.

In the calendar, 25 December and 1 January are full (the seed closes them). Tomorrow is the first date that can be booked
(`MIN_LEAD_DAYS` in `backend/.env.example`). **Placing an order does not take a date**: a day only turns *sebagian* (partly
taken) or *penuh* once a verified payment takes one of its places. The booking, payment and
mail settings (`DP_MINIMUM`, `BALANCE_DUE_DAYS`, `ORDER_VALID_HOURS`, `MAX_PENDING_PROOFS_PER_ORDER`, `STORAGE_DIR`, `COMPANY_*`,
`SMTP_*`, `APP_URL`) all have defaults, so an existing `.env` keeps working; they are listed in `backend/.env.example`. The company and
bank details on invoices are fictional. Uploaded proofs are kept in `backend/storage/private/` (git-ignored, and never served as static
files): a proof leaves the server only through `GET /payments/:id/proof`, for the order's owner and for staff. Updating from an earlier
version? Run `pnpm migration:run` first: Phase 5 added the `payments` and `files` tables, and voiding and expiry added columns to them.

## Test it

Run these in `backend/`:

| Command | What it does |
|---|---|
| `pnpm test` | Unit tests. No database needed. |
| `pnpm test:e2e` | End-to-end tests against the real test database (`docker compose up -d db-test`). |
| `pnpm test:cov` | Both, with coverage. **Fails if any figure drops below 70 %.** The report is in `backend/coverage/`. |
| `pnpm lint` · `pnpm typecheck` | ESLint, and `tsc` over source and tests. |

The end-to-end tests never read `backend/.env`, and refuse to run against any database whose name
does not end in `_test`, and they write uploaded proofs to a folder under the system's temp directory, never to `backend/storage`.
`test/concurrency.e2e-spec.ts` is the test that matters most: two orders for the last place of a day, approved at the same instant,
must give exactly one of them the day (TECHNICAL_DESIGN.md §5.4).

## Database migrations

The schema only ever changes through migrations (`synchronize` is off).

```bash
pnpm migration:generate src/database/migrations/<Name>   # diff the entities against the database
pnpm migration:run                                       # apply pending migrations
pnpm migration:revert                                    # undo the last one
```

## Notes

- **pnpm 12 blocks dependency build scripts** until they are approved. The decisions are recorded in
  `backend/pnpm-workspace.yaml`; the three it denies are optional native fallbacks or telemetry.
- The test database lives in memory, so restarting its container wipes it; every e2e run re-applies the migrations.
- Everything in `docker-compose.yml` is for local development only: throwaway passwords, ports bound to `127.0.0.1`.

## Submission archive

The LMS takes one file of at most 10 MB. Build it from committed files only, so `node_modules`, `.env`
and uploads cannot get in:

```bash
git archive --format=zip -o fotompel-submission.zip HEAD
```
