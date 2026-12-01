# FotoMpel — Technical Design: Event Service Booking Platform

> **Version:** 0.9 (Phases 0 to 5 built, plus voiding a payment and expiring unpaid orders from Phase 6)
> **Last Updated:** 2026-12-01
> **Course:** [X02] Final Project — Framework Programming (Pemrograman Berbasis Kerangka Kerja), ITS Informatics
> **Project type:** 💡 Custom Project (individual)
> **Deadline:** Mon 21 Dec 2026, 23:59:59 — one file, ≤ 10 MB, uploaded to NZ LMS (`[X02] The Final Project`)
> **Author:** Ahmad Muqorrobin (5025231254)

---

## Table of Contents

0. [Status & Relationship to the PhotoJo Design](#0-status--relationship-to-the-photojo-design)
1. [Summary & Scope](#1-summary--scope)
2. [Scope](#2-scope)
3. [Architecture](#3-architecture)
4. [Data Model](#4-data-model)
5. [Business Rules](#5-business-rules)
6. [Security Model](#6-security-model)
7. [API](#7-api)
8. [Email & Background Jobs](#8-email--background-jobs)
9. [Frontend](#9-frontend)
10. [Testing Strategy](#10-testing-strategy)
11. [Roadmap & Phases](#11-roadmap--phases)
12. [Risks & Mitigations](#12-risks--mitigations)
13. [Open Decisions](#13-open-decisions)

---

## 0. Status & Relationship to the PhotoJo Design

**Status:** 🚧 **v0.9. Phases 0 (foundation), 1 (authentication and RBAC), 2 (the catalogue), 3 (availability), 4 (pricing and orders) and 5 (payments and the date lock) are built and verified, and so are the first two items of the optional Phase 6 (voiding a payment and expiring unpaid orders). Phase 8 is not built; the rest of Phase 6, and Phase 7, are optional.** Sections 1–12 describe the design; every choice that is
not yet confirmed is listed in §13 with a recommended default. **Where an open decision has no answer by the
phase that needs it, its recommendation becomes the decision.**

**Relationship to PhotoJo.** FotoMpel is a **ground-up rebuild** of the booking system designed for the PhotoJo
website (`PhotoJo-Website/TECHNICAL_DESIGN_V2.md`, which the author wrote). PhotoJo runs on a Supabase backend
(Postgres + Row-Level Security + SQL functions + one edge function) behind static HTML. This course requires a
framework-based backend with hand-built JWT auth, local file storage and Jest/Supertest E2E tests, so **no PhotoJo
code is reused**. What carries over is the *domain design* — the pricing rules, the date-lock model, the
payment/invoice model and the order lifecycle — which already survived a real-world design process. §2.3 lists what
is carried, changed and dropped, and why.

**What FotoMpel is not.** It is not PhotoJo, and it does not touch PhotoJo's systems. PhotoJo is a real
business's live site: its prices, bank details, addresses, copy deck and `.env` files stay out of this repository
and out of the presentation video (risk R14). The seed accounts, cities and company details are fictional. The one deliberate
exception is the demo **catalogue**: by the author's decision (2026-11-16, O22) it follows PhotoJo's *public* service page (service
names, tiers, durations, prices and add-on rules, all of which any visitor can read), so the demo shows believable numbers. Its
descriptions are written fresh.

---

## 1. Summary & Scope

### 1.1 What This Builds

FotoMpel is a web platform where customers **book event-service packages** (a photobooth for a wedding, a 360° video
booth for a party) for a **date and city**, pay a deposit or the full amount, and receive numbered invoices; and where
staff **verify payments, manage the calendar and run the catalogue** from a role-protected back office.

The hard part — and the reason this is more than CRUD — is that **a date is a scarce resource**. A city can host only
so many events per day, several customers can order the same last slot, and money decides who gets it. The system must
price orders on the server, lock a date atomically when enough money is verified, never double-book under concurrent
requests, and keep every invoice a frozen, auditable record.

**Mascot:** Tompel. Used for empty states, the 404 page and email footers (a "Could" item, §2.1).

### 1.2 Decision Log

| # | Decision | Outcome | Decided |
|---|---|---|---|
| **D1** | Project choice | **Custom project:** an event-service booking platform, based on the existing PhotoJo booking system (not the pre-defined E-commerce Dashboard) | 2026-10-27, author |
| **D2** | Product name | **FotoMpel** (code prefix `FM`). A distinct product, not a re-skin of PhotoJo: no client data; seed accounts and company details are fictional, and the catalogue follows PhotoJo's public service page (§0, R14, O22) | 2026-10-27, author; recommended and accepted |
| **D3** | Default rule | Every row in §13 carries a recommended default, **which applies unless the author changes it before its "needed by" phase** | 2026-10-27 |
| **D4** | Deadline and submission format | **Mon 21 Dec 2026, 23:59:59**, through NZ LMS as **a single file of at most 10 MB**: source code plus `youtube.link`. The video itself is on YouTube, unlisted. **Internal target: submit Fri 18 Dec** (§11.2, R21) | 2026-10-27, from the LMS assignment page |
| **D5** | Frontend framework | **React** (with Vite and TypeScript) | 2026-10-27, author |
| **D6** | Local infrastructure | **Docker Compose** (Docker Desktop confirmed working on the author's machine) | 2026-10-27, author |
| **D7** | Language | **Bahasa Indonesia** for the UI and every customer-facing email. Code, identifiers, API error `code`s and this document stay in English; the UI maps each `code` to an Indonesian message (§3.3, §9) | 2026-10-27, author |
| **D8** | Artwork | The **author supplies the artwork (including Tompel) incrementally, once the UI takes shape.** The UI ships with placeholders so nothing waits on art; artwork is SVG or WebP and budgeted at ≈ 3 MB in total because of the 10 MB archive limit (§9, R21) | 2026-10-27, author |
| **D9** | Version control | The project folder `X02/` is a **git repository** (created by the author, 2026-10-27), separate from PhotoJo's. The submission archive is built from it with `git archive` (§11.5) | 2026-10-27, author |
| **D10** | Lecturer pre-approval | **Skipped by the author.** The project proceeds without early feedback on its complexity assessment (R17) | 2026-10-27, author |
| **D11** | Backend stack generation | **NestJS 11, TypeORM 0.3, TypeScript 5.9, Jest 30**, all CommonJS. NestJS 12, the current major, is **ESM-only** and its scaffold replaces Jest with Vitest, while the course requires Jest and Jest's ESM support is experimental. Revisit only if the course accepts Vitest | 2026-10-27, found in Phase 0 |
| **D12** | UUID primary keys | Generated by PostgreSQL's built-in `gen_random_uuid()`, with no extension: TypeORM is configured with `uuidExtension: 'pgcrypto'` and `installExtensions: false`. Left at its default it silently installs `uuid-ossp` and generates `uuid_generate_v4()` | 2026-10-27, found in Phase 0 |
| **D13** | Transaction isolation for date claiming | **`READ COMMITTED`, PostgreSQL's default, and it must stay there.** Under `REPEATABLE READ` the slot lock no longer protects the count (spike result, §5.4) | 2026-10-27, found in Phase 0 |
| **D14** | Authentication libraries | **`@nestjs/jwt` 11**: version 12 is ESM-only, the same trap as D11, found by installing it. **`argon2`** runs from its bundled Windows prebuild, so its install script is denied in `pnpm-workspace.yaml` (R13 closed). **`cookie-parser`** reads the refresh cookie. No Passport | 2026-10-27, found in Phase 1 |
| **D15** | Where the tokens live | The access token is **in JavaScript memory only**. The refresh token is a cookie `fm_refresh`: `HttpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`, and `Secure` only when `NODE_ENV=production` (plain `http://localhost` cannot carry it). A non-secret "this browser had a session" hint in `localStorage` lets a first-time visitor skip the silent refresh | 2026-10-27, Phase 1 (O2) |
| **D16** | Refresh-token reuse stays strict | Presenting a rotated token revokes its whole family, with **no grace window**: a grace window would let a thief who refreshed first keep the newest token. The cost is that two uses at once look like theft, so the browser serialises its own refreshes (one request per tab, a Web Lock across tabs). Measured in real Chrome: without the lock 2 of 4 simultaneous reloads lost a session, with it 0 of 4 | 2026-10-27, found in Phase 1 |
| **D17** | Accent colour | A near-black charcoal, **`#333740`**, because Tompel is a tuxedo cat. It is four theme tokens (`--color-accent`, `-hover`, `-soft`, `-muted`) in `frontend/src/index.css`, and components say `bg-accent`, never a colour name, so the palette changes in one place when the artwork arrives | 2026-10-29, author (asked for `#333333` or `#333740`; `#333740` was used) |

### 1.3 Glossary

| Term | Meaning |
|---|---|
| **DP** (down payment) | A partial payment. Here: any amount, with a configurable minimum (default Rp 500.000) that locks the date |
| **H-3** | Three days before the event. The balance is due by then; an event closer than H-3 must be paid in full |
| **WIB** | Western Indonesia Time, UTC+7 (`Asia/Jakarta`). Every business date and deadline is judged in WIB (§5.1) |
| **Lock / hold a date** | An order *holds* its (city, date) slot, consuming one unit of that day's capacity (§5.4, §5.5) |
| **Proof (of payment)** | A screenshot or PDF of a bank transfer that the customer uploads for staff to verify |
| **Rp / IDR** | Indonesian Rupiah. Stored as whole-number integers, never floats |

### 1.4 Requirements Traceability

How the design answers `final-project.pdf`.

| PDF requirement | Where it is met |
|---|---|
| **2.1.1** Registration: validation, hashed passwords | §6.1 — argon2id, email/password/WhatsApp validation (§5.8); `POST /auth/register` |
| **2.1.2** Login with JWT, secure client storage, expiry, **refresh tokens** | §6.1 — 15-min access token in memory, 7-day rotating refresh token in an `httpOnly` cookie, reuse detection |
| **2.1.3** RBAC, guards, **401 / 403** | §6.2 — `customer` / `operator` / `admin`; global `JwtAuthGuard` + `RolesGuard`; ownership checks in §6.3 |
| **2.1.4** Security practices: CORS, validation, SQLi/XSS | §6.5 — `ValidationPipe` (whitelist), CORS allow-list, parameterised queries, Helmet, escaped templates |
| **2.2.1** File upload: type/size limits, local storage, tied to entities | §6.4 — Multer disk storage; service images (public) and payment proofs (private); `files` table |
| **2.2.2** Search, filter, pagination | §7.2 — catalogue, my orders, staff orders, payment queue, users, audit log |
| **2.3** E2E tests: Jest, Supertest, `@nestjs/testing`, ≥ 70 % coverage, lifecycle hooks, 401/403 cases | §10 — coverage threshold enforced in Jest config from Phase 0 |
| **4** CRUD REST · Email · File upload · Auth · Search | All five, in §7, §8, §6.4, §6.1, §7.2 |
| **4.3.1** ≥ 6 user stories; document idea, features, **database schema** | §2.1 (26 stories), §4 |
| **1.3** Deliverables: source, video, `youtube.link` | §11, Phase 8 checklist |

### 1.5 Complexity Case

The instructor assesses a custom project's complexity (PDF §4.3). Mapped against the PDF's own list (§3.1.2),
this is the case to put to them, **including the honest gaps**.

| PDF criterion | FotoMpel |
|---|---|
| Complex data models with many relationships | **Yes.** 14 tables in the Essentials (18 in the full design); `orders → order_items / payments → invoices`, plus catalogue, availability, files and the outbox (§4) |
| Advanced business logic and calculations | **Yes.** Server-side pricing with add-on rules, deposit/balance rules, an order state machine, per-payment invoice snapshots (§5). Unpaid orders expire (Phase 6); vouchers are a Could and not built |
| Multiple roles with fine-grained permissions | **Yes.** Three roles with a permission matrix and ownership checks on every owner-scoped route (§6.2–6.3). Voiding a payment is admin-only (Phase 6); the admin hold is a Could and not built |
| Concurrency and state integrity | **Yes.** Row-locked date claiming with a dedicated concurrent-request test (§5.4, §10) |
| Background work | **Yes, built in Phase 4.** A transactional email outbox with a retrying worker that claims rows with `FOR UPDATE SKIP LOCKED` (§8). A scheduled job expires unpaid orders (Phase 6); reminders are not built |
| Real-time features | **Not in the base scope.** Optional server-sent events (Could, U-26) |
| Sophisticated algorithms | **Not claimed.** The difficulty is correctness under concurrency and money rules, not algorithmic novelty |

---

## 2. Scope

### 2.1 User Stories

Priority tiers: **Must** = the **Essentials**: the PDF's required features and the booking/payment core. **The plan builds
only these** (§11.1). **Should** = completes the product; built only with time that is genuinely ahead of plan, in the order
of §11.1's bundle. **Could** = polish and extras, not planned. **Any Should or Could story left unbuilt is removed from the
final version of this document**, so the submitted document describes what was actually built. The Must tier alone covers
all five core technical requirements.

#### Customer

| ID | As a customer, I want to… | PDF feature | Tier | Phase |
|---|---|---|---|---|
| **U-01** | register and log in, stay logged in via refresh, and log out | Auth | Must | 1 |
| **U-02** | reset a forgotten password through an emailed link | Auth, Email | Should | 6 |
| **U-03** | browse, search, filter and sort services and packages | Search | Must | 2 |
| **U-04** | see which dates are free, half-booked or full for a city | READ | Must | 3 |
| **U-05** | get a price quote for a selection (the optional voucher belongs to U-18, which is Could, so a quote has no voucher) | READ | Must | 4 |
| **U-06** | place a booking and get an order code, an invoice and a confirmation email | CRUD, Email | Must | 4 |
| **U-07** | view my order history (filter by status/date, paginated) and open my invoices | READ, Search | Must | 4 |
| **U-08** | upload a proof of payment and see whether it was accepted | File upload | Must | 5 |
| **U-09** | cancel an order that has no payment yet | UPDATE | Must | 4 |
| **U-10** | edit my profile and change my password | UPDATE | Could | 7 |

#### Staff (operator and admin)

| ID | As staff, I want to… | PDF feature | Tier | Phase |
|---|---|---|---|---|
| **U-11** | search and filter all orders, and open one | Search | Must | 4 |
| **U-12** | approve or reject submitted proofs, or record a payment myself, so the date locks once enough is paid | UPDATE, Email | Must | 5 |
| **U-13** | block and unblock dates and see real booking counts on a calendar | CRUD | Should | 6 |
| **U-14** | extend, reactivate or cancel an order | UPDATE | Should | 6 |
| **U-15** | create an order on behalf of a customer who booked by phone or WhatsApp | CREATE | Could | 7 |

#### Admin

| ID | As an admin, I want to… | PDF feature | Tier | Phase |
|---|---|---|---|---|
| **U-16** | manage services, packages and add-ons (several images per service is a Should, with its own upload endpoint) | CRUD | Must | 2 |
| **U-17** | manage cities and their daily capacity (the seeded cities work without this screen) | CRUD | Should | 6 |
| **U-18** | manage vouchers | CRUD | Could | 7 |
| **U-19** | manage staff accounts: change roles and deactivate, never leaving zero admins (inviting by email is a further stretch, O18) | Auth, RBAC | Could | 7 |
| **U-20** | void a mis-recorded payment (Should), or hold a date for a client who pays later (Could), each with a recorded reason | RBAC | Should | 6 |
| **U-21** | see a dashboard: revenue and orders over time, status breakdown, top packages, unpaid balances, upcoming events | READ | Could | 7 |
| **U-22** | read an append-only audit log of who changed what | READ, Search | Could | 7 |

#### System

| ID | The system should… | PDF feature | Tier | Phase |
|---|---|---|---|---|
| **U-23** | expire unpaid orders after 48 h and email the customer | Email | Should | 6 |
| **U-24** | email balance-due reminders before the deadline | Email | Should | 6 |
| **U-25** | email admins a weekly sales summary | Email | Could | 7 |
| **U-26** | push live availability and queue changes to open pages (SSE) | Real-time | Could | 7 |

### 2.2 Explicitly Out of Scope

| Not doing | Why |
|---|---|
| Online payment gateway (Midtrans/QRIS) | PhotoJo deprioritised it (its D10) and the course does not ask for it. A `method` column keeps the door open. Optional sandbox integration is a stretch (§13, O8) |
| Refunds | PhotoJo's rule — *no payment received is refundable* — is kept. Cancelling never creates a refund; a mistaken payment is voided by an admin |
| Customer reviews, FAQ, announcements, galleries, studio listings | PhotoJo content-management features. Not part of booking |
| Lead capture and traffic counters | Marketing analytics for a public brochure site |
| Automatic promotions | One discount mechanism (vouchers) is enough to demonstrate pricing rules |
| Rescheduling an order to another date | Built in PhotoJo, but rare there (1–2 % of orders). Cancel and rebook instead |
| WhatsApp-only "consultation" packages and out-of-area routing | PhotoJo's WhatsApp hand-off. FotoMpel's notification channel is email, as the course requires |
| Frontend automated tests | The course requires backend E2E only (PDF §2.3) |
| Cloud deployment | Not a deliverable. Runs locally via Docker Compose (§13, O19) |
| Multi-currency, i18n framework | One currency, one UI language: Bahasa Indonesia (D7) |

### 2.3 PhotoJo → FotoMpel: What Carries Over

#### Carried over (the design survived contact with a real business)

| Idea | PhotoJo source | Why keep it |
|---|---|---|
| **Server decides every price.** The client sends selections, never amounts | `create_order`, R5 | A browser-computed price is a vulnerability the moment it becomes an invoice |
| **Prices are copied into `order_items`** | §5.2 | Last month's invoice must not change when prices do |
| **A date locks when verified payments reach the DP minimum, not at order time** | D12 | An unpaid order holds nothing, so slow payers cannot block ready ones. First to pay wins |
| **Capacity is per city and per day, and is data** | D8, R22 | Changing "Surabaya can run 2 events a day" is an admin edit, not a deploy |
| **Order state machine**: awaiting_payment → partially_paid → paid, plus cancelled and expired | `order_status` | Small, testable, matches the real flow |
| **48-hour validity, extendable, reactivatable** | D13 | A fixed expiry was the wrong shape for slow-paying corporate clients |
| **Per-payment invoice numbering** `…/01` opening bill, `…/02` onward one per payment | D12–D13 | Every invoice states exactly what was paid and what remains |
| **Frozen invoice snapshots** | `invoices` | An issued document never silently changes |
| **A payment recorded in error can be voided, with a reason** | D13 | Mistakes happen; deleting money records is worse |
| **Indonesian mobile validation** `^628[1-9][0-9]{6,11}$` after normalisation | "Contact validation" | Length alone accepted junk numbers |
| **Dates judged in WIB, not UTC** | `create_order` | A UTC midnight bug would shift H-3 by a day |
| **Rate limits on every public door** | migration 32 | Same threat model |
| **Append-only audit log with a snapshot of the actor's name** | `audit_log` | Renames must not rewrite history |
| **"Never leave zero superadmins" guard** | R25 | The panel must not lock itself out |

#### Changed

| Aspect | PhotoJo | FotoMpel | Why |
|---|---|---|---|
| Backend | Supabase (Postgres, RLS, SQL functions, edge function) | **NestJS + PostgreSQL** | Course requirement; this is what is graded |
| Authorisation | Row-Level Security policies | **Guards + service-level ownership checks** | Application-layer RBAC is what the course asks for |
| Accounts | Staff only; customers anonymous | **Customer accounts** + staff accounts | The course requires registration, login and order history |
| Business logic | ~80 SQL function definitions | **TypeScript services inside DB transactions** | Same guarantees, testable with Jest |
| Files | Supabase Storage buckets | **Local disk**, `files` table | PDF §2.2.1 |
| Payment confirmation | Staff record payments; staff attach proof | **Customer uploads proof → staff verify** (staff can still record directly) | Gives the upload feature a real owner and a 403 case, and a verification queue |
| Notifications | WhatsApp click-to-chat | **Email** via a transactional outbox | PDF §4 |
| Booked-count | Trigger-maintained `booked_count` | **No stored counter.** Count holding orders under a slot-row lock | PhotoJo's own lesson: *a number maintained in two places drifts* |
| Roles | superadmin / admin / operator | **admin / operator** (+ customer) | One fewer tier; admin also owns cities and users |
| Discounts | Promotions and vouchers | **Vouchers only** | Scope |

#### Dropped

Leads and gate counters · dynamic content (media, reviews, FAQ, announcements, studios) · frames and backgrounds
editors and the "Together" product · Photobox `whatsapp_only` packages · rescheduling · Google Calendar links ·
Vercel, DNS and old-site coexistence · the QRIS ceiling logic.

---

## 3. Architecture

### 3.1 Overview

```
 Browser (React SPA)
   │  access token in memory
   │  refresh token in httpOnly cookie
   ▼
 NestJS API  /api/v1  ──────────────────────────────────────────────────┐
   │  global pipeline: Helmet → CORS → Throttler → JwtAuthGuard          │
   │                   → RolesGuard → ValidationPipe → controller        │
   │                   → service (transaction) → exception filter        │
   ├── PostgreSQL (TypeORM)      ── orders, payments, invoices, …        │
   ├── Local disk  storage/public/   (service images, served statically) │
   │               storage/private/  (payment proofs, authorised stream) │
   ├── email_outbox table ── Scheduler worker ──> SMTP (Mailpit in dev)  │
   └── Scheduler: expiry sweep · reminders · weekly summary              │
                                                                         │
 Tests: Jest + Supertest + @nestjs/testing ──> same app, separate DB ────┘
```

The system is a **modular monolith**: one deployable NestJS app, one database, feature modules with explicit
boundaries. No microservices, no queue broker, no Redis (§13, O6).

### 3.2 Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime / language | Node.js 22 · TypeScript 5.9 (strict) in the backend | `engines` says ≥ 22. The frontend uses TypeScript 6 (its own toolchain) |
| Package manager | **pnpm 12** | The PDF's coverage command is `pnpm test:cov`. pnpm 12 blocks dependency build scripts until approved; the decisions are in `backend/pnpm-workspace.yaml` |
| Backend | **NestJS 11** (CommonJS) | `@nestjs/config`, `@nestjs/jwt`, `@nestjs/throttler`, `@nestjs/schedule`, `@nestjs/swagger`, `@nestjs/platform-express`. NestJS 12 is ESM-only and defaults to Vitest, so the course's Jest requirement pins the previous major (D11) |
| Database | **PostgreSQL 17** | Row locks, partial indexes and `CHECK` constraints carry real weight here |
| ORM | **TypeORM 0.3** *(O1)* | Built-in `pessimistic_write` locking, **proven by the Phase 0 spike** (§5.4). UUID keys use `gen_random_uuid()` (D12) |
| Validation | `class-validator` + `class-transformer` | Global `ValidationPipe`: `whitelist`, `forbidNonWhitelisted`, `transform` |
| Auth | `@nestjs/jwt` **11** + own guards; **argon2id** via `argon2` *(O3)*; `cookie-parser` | Custom guard instead of Passport: fewer layers to explain. `@nestjs/jwt` 12 is ESM-only, so the previous major is pinned like Nest itself (D14) |
| Uploads | Multer `diskStorage`, hand-written magic-byte check | Avoids a dependency whose newer majors may be ESM-only under Jest |
| Email | `nodemailer` + Handlebars templates; **Mailpit** in dev/test | Handlebars escapes by default |
| API docs | Swagger (OpenAPI) at `/api/docs` | Doubles as a demo tool for admin-only endpoints |
| Tests | Jest 30 (`ts-jest`), Supertest, `@nestjs/testing` | As required (PDF §2.3). Two Jest projects, `unit` and `e2e`, run together by `pnpm test:cov` (§10) |
| Frontend | **React 19 + Vite 8 + TypeScript 6**, React Router 7, Tailwind CSS 4 *(D5)* | Course accepts any framework or template engine. Linted with oxlint (the Vite template's default) |
| Local infra | Docker Compose: Postgres (dev), Postgres (test), Mailpit | *(D6)* |

### 3.3 Backend Modules & Cross-Cutting Concerns

| Module | Responsibility |
|---|---|
| `AuthModule` | register, login, refresh rotation, logout, password reset, accept invite; guards and decorators |
| `UsersModule` | profile, staff management, invite, last-admin guard |
| `CatalogueModule` | services, packages, add-ons, service-add-on rules, service images |
| `LocationsModule` | cities, capacity, per-date blocks and overrides |
| `AvailabilityModule` | public month view (state labels only), admin calendar (real counts), slot locking primitive |
| `PricingModule` | pure pricing functions (quote, discount, rules). No I/O, so trivially unit-tested |
| `VouchersModule` | voucher CRUD and redemption |
| `OrdersModule` | quote, create, list, cancel, extend, reactivate, expiry; order state machine |
| `PaymentsModule` | submit proof, approve, reject, record, void; the date-locking transaction |
| `InvoicesModule` | numbering, snapshot, void, public token view |
| `FilesModule` | upload pipeline, validation, storage, authorised streaming, orphan cleanup |
| `MailModule` | outbox writer, template renderer, SMTP sender, worker |
| `TasksModule` | scheduled jobs. Each job is a plain service method, so tests call it directly |
| `DashboardModule` | aggregate reports |
| `AuditModule` | append-only log writer and reader |
| `HealthModule` | `GET /health` |

**As built (Phase 4).** What differs from, or adds to, the table above:

- **Pricing is a folder of pure functions, not a Nest module** (`src/pricing/quote.ts`): it has nothing to inject. `OrdersService` loads the
  catalogue rows (through `CatalogueService.loadForPricing`, exported by `CatalogueModule`) and passes them in, so every rule is unit-tested without a
  database. There is no `VouchersModule` (U-18 is Could).
- **`OrdersModule`** holds quotes, placing an order, a customer's list, the staff list, opening one order and a customer's cancel. Its controllers are
  `OrdersController` (`/orders`) and `StaffOrdersController` (`/staff/orders`).
- **`InvoicesModule`** issues the invoices (called inside the order's or the payment's transaction), reads them, and marks one void when its payment is voided
  (Phase 6). The public-token view is not built; it belongs to staff-entered orders.
- **`MailModule`** is the outbox writer (`OutboxService.enqueue`), the template renderer (Handlebars), the SMTP transport (nodemailer) and the worker's
  body (`OutboxService.processDue`). **`TasksModule`** holds the timer that calls it every 30 seconds. `@nestjs/schedule` is loaded only outside
  `NODE_ENV=test`, so no timer can fire inside a test.
- `AvailabilityModule` now exports `AvailabilityService` and binds `DateHolds` to `OrderDateHolds`, which counts rows of `orders` (§5.5).

**As built (Phase 5).** What differs from, or adds to, the table above:

- **`PaymentsModule`** holds the customer's proof upload, the staff's decisions and the one routine that makes a payment count. Its controllers are `PaymentsController`
  (`POST /orders/:orderId/payments`, `GET /payments/:id/proof`) and `StaffPaymentsController` (`/staff/payments`, approve, reject, and recording a payment directly).
  `PaymentsService` is the transaction and its locks; **`PaymentSettlement`** is `settlePayment` of §5.4, in a file of its own so it can be read on its own, and approving a proof and
  recording a payment both end in it. `deriveStatus` (a pure function) lives with the orders.
- **`FilesModule`** checks an upload by its first bytes (`detectFileType`), stores it under a name it makes up, and reads it back. It has no routes: a file is served by the route of
  whatever owns it, after that route has checked who is asking. `StoredFile` is the class of the `files` table, so it is never mistaken for the browser's `File`.
- **`AvailabilityModule`** now also exports **`DateClaims`**: the three steps of §5.4 that take a place on a day (make sure the day's row exists, lock it, count). It is the only code that
  does, and the only caller is `PaymentSettlement`.
- **`InvoicesModule`** gained `issueForPayment`, which writes the invoice of an accepted payment (§5.6). **`MailModule`** gained three templates (§8.2).
- `OrdersModule` reads `payments` (for an order's payment list, and to refuse a cancel while a proof is waiting) but never writes it, as `AvailabilityModule` reads `orders`.

**Cross-cutting (registered globally, configured by one `configureApp(app)` function that both `main.ts` and the E2E
tests call, so tests exercise the same pipeline as production):**

| Concern | Implementation |
|---|---|
| Authentication | `JwtAuthGuard` as `APP_GUARD`; routes opt out with `@Public()` |
| Authorisation | `RolesGuard` reading `@Roles('operator', 'admin')`; ownership rules live in services (§6.3) |
| Validation | `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`. Unknown fields such as a client-sent `price` are rejected, not ignored |
| Errors | One exception filter producing `{ statusCode, code, message, details?, path, timestamp }`. `code` is stable and machine-readable (`DATE_TAKEN`, `VOUCHER_EXPIRED`). `message` is English and for developers; **the UI shows an Indonesian string looked up by `code`** (D7), so a validation failure (`VALIDATION_FAILED`, 400) carries one `details` entry per broken rule, `{ field, code, message }`: `IS_EMAIL`, `MIN`, `UNKNOWN_FIELD` (a field the DTO does not declare), and custom codes such as `INVALID_WHATSAPP`. Unexpected errors answer `INTERNAL_ERROR` and never expose their cause |
| Rate limiting | `ThrottlerGuard` globally, with stricter per-route overrides (§6.5) |
| Serialisation | `ClassSerializerInterceptor` + `@Exclude()` so `passwordHash` can never leave the API |
| Audit | `AuditService.record()` called *inside* the same transaction as the change it describes |
| Clock | An injectable `Clock` provider (`now()`), so every time rule is testable |
| Pagination | Shared `PaginationQueryDto` and `Paginated<T>` envelope `{ data, meta: { page, limit, total, totalPages } }`. Built in Phase 2 (`src/common/pagination/`): `page` is capped at 10 000 and `limit` at 100, so an absurd page is a `400` and not a database error |

### 3.4 Repository Layout

```
X02/
├── TECHNICAL_DESIGN.md
├── final-project.pdf
├── youtube.link                     ← deliverable
├── README.md                        ← run, seed, test, and how the submission archive is built
├── .gitignore · .gitattributes      ← node_modules, .env, storage/, coverage/, dist/ ignored; LF line endings
├── docker-compose.yml               ← postgres (dev), postgres (test), mailpit
├── backend/
│   ├── jest.config.js               ← two Jest projects (unit, e2e) and the 70 % coverage gate
│   ├── src/
│   │   ├── main.ts · app.module.ts · configure-app.ts
│   │   ├── config/                  ← env.validation.ts (fails fast on a bad .env)
│   │   ├── common/                  ← clock/, exceptions/, filters/, http/, pagination/, swagger/, utils/ (phone, duration, money, like, defined, wib-time), validation/
│   │   ├── database/                ← data-source-options.ts (shared), data-source.ts (CLI), snake-naming.strategy.ts, pg-errors.ts, migrations/, seeds/ (run-seed.ts, seed-users.ts)
│   │   └── auth/ users/ catalogue/ locations/ availability/ pricing/ vouchers/
│   │       orders/ payments/ invoices/ files/ mail/ tasks/ dashboard/ audit/ health/
│   ├── test/                        ← env.ts, global-setup.ts, helpers/, one *.e2e-spec.ts per feature, spikes/ (throw-away)
│   ├── storage/                     ← git-ignored: public/ and private/
│   └── .env.example                 ← committed; real .env never is
└── frontend/                        ← Vite + React: src/{api, components, i18n, layouts, pages}, router.tsx
```

### 3.5 Configuration & Environments

All tunable business rules are **environment configuration with documented defaults**, validated at startup. Capacity is
*data* (admin-editable); these are policy constants. Promoting them to a settings table is a later option.

| Key | Default | Meaning |
|---|---|---|
| `DP_MINIMUM` | `500000` | Verified payments reaching `min(DP_MINIMUM, total)` lock the date |
| `BALANCE_DUE_DAYS` | `3` | Balance due this many days before the event (H-3) |
| `ORDER_VALID_HOURS` | `48` | Unpaid order validity |
| `MIN_LEAD_DAYS` / `MAX_HORIZON_DAYS` | `1` / `365` | Earliest and latest bookable `event_date`, from today in WIB |
| `MAX_PENDING_PROOFS_PER_ORDER` | `3` | Abuse bound |
| `APP_TIMEZONE` | `Asia/Jakarta` | Business time zone for dates, cron and reminders |
| `COMPANY_*` | fictional | Name, address and bank account printed on invoices |

**Settings that exist so far** (Phases 0, 1, 3 and 4; validated by `src/config/env.validation.ts`; `backend/.env.example` lists them). The
business-rule keys above are added by the phase that first uses them; `APP_TIMEZONE` has not been needed (both jobs run on an interval, not at a time of day). A bad value
stops the app at startup with every problem listed. Tests never read `.env`: `test/env.ts` supplies their settings.

| Key | Default | Meaning |
|---|---|---|
| `NODE_ENV` | `development` | `development`, `test` or `production` |
| `PORT` | `3000` | API port |
| `DATABASE_URL` | required | PostgreSQL connection URL. With `NODE_ENV=test` its database name must end in `_test` |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated frontend origins a browser may call from; no path, no trailing slash |
| `SWAGGER_ENABLED` | `true` | Swagger UI at `/api/docs` |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | `60000` / `100` | Rate limit: requests per window, per client address |
| `JWT_SECRET` | **required**, no default | Signs the access tokens (HS256). At least 32 characters, or the app refuses to start; the message says how to generate one. Never committed: `.env.example` leaves it empty |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | `15m` / `7d` | Lifetimes of the access token and of the refresh cookie: a whole number and `s`, `m`, `h` or `d` |
| `MIN_LEAD_DAYS` / `MAX_HORIZON_DAYS` | `1` / `365` | Which event dates can be booked, counted from today in Jakarta: no sooner than `MIN_LEAD_DAYS` from now (`0` allows today) and no later than `MAX_HORIZON_DAYS`. Whole numbers, 0 to 365 and 1 to 1095. A horizon shorter than the lead time stops the app at start-up, since no date could be booked |
| `DP_MINIMUM` | `500000` | The deposit: verified payments reaching `min(DP_MINIMUM, total)` lock the date. Whole rupiah, 1 to Rp 1.000.000.000 |
| `BALANCE_DUE_DAYS` | `3` | The balance is due this many days before the event (H-3), and an event closer than that is paid in full. 1 to 60 |
| `ORDER_VALID_HOURS` | `48` | How long an order is open for payment, from when it was placed. 1 to 720 |
| `MAX_PENDING_PROOFS_PER_ORDER` | `3` | How many payment proofs of one order may wait for staff at the same time (a bound on abuse). 1 to 20 |
| `STORAGE_DIR` | `./storage` | Where uploaded files are kept; payment proofs go to `private/` below it. Counted from where the API starts (`backend/`), git-ignored, and never served as static files. Tests use a folder under the system's temp directory |
| `COMPANY_NAME` · `COMPANY_ADDRESS` · `COMPANY_BANK_NAME` · `COMPANY_BANK_ACCOUNT` · `COMPANY_BANK_HOLDER` | fictional | Who an invoice is from and where to pay (`FotoMpel`, `Jl. Contoh No. 1, Surabaya`, `Bank Contoh`, `0000 0000 00`). The real details belong in `.env`, never in the repository (R14). They are copied into each invoice when it is issued |
| `SMTP_HOST` · `SMTP_PORT` · `MAIL_FROM` | `localhost` · `1025` · `FotoMpel <no-reply@fotompel.test>` | The mail server the outbox sends through: Mailpit in development |
| `APP_URL` | `http://localhost:5173` | Where the web app lives, for the links in emails. No path, no trailing slash |

| Environment | Database | Mail | Cron |
|---|---|---|---|
| `development` | `fotompel` | Mailpit | on |
| `test` | `fotompel_test`. **Tests refuse to run against any database whose name does not end in `_test`**: enforced by `validateEnv` when `NODE_ENV=test`, and again by the test global setup before it runs any migration | Mailpit or a stub transport | **off**; jobs are called directly |
| demo recording | `fotompel` (seeded) | real SMTP or Mailpit | on |

**Host ports** are chosen to avoid clashing with other local projects (the author runs other Docker stacks, including PhotoJo's):
dev Postgres **5433**, test Postgres **5434**, Mailpit SMTP **1025** and UI **8025**, API **3000**, Vite **5173**. None of them
is the default Postgres port 5432.

---

## 4. Data Model

### 4.1 Entity Relationships

```mermaid
erDiagram
  USERS ||--o{ REFRESH_TOKENS : has
  USERS ||--o{ ONE_TIME_TOKENS : has
  USERS |o--o{ ORDERS : places
  USERS ||--o{ FILES : uploads
  USERS |o--o{ AUDIT_LOG : acts_in
  SERVICES ||--o{ PACKAGES : offers
  SERVICES ||--o{ SERVICE_ADDONS : allows
  ADDONS ||--o{ SERVICE_ADDONS : offered_via
  SERVICES ||--o{ SERVICE_IMAGES : shows
  FILES ||--o| SERVICE_IMAGES : backs
  LOCATIONS ||--o{ AVAILABILITY_SLOTS : has
  LOCATIONS ||--o{ ORDERS : hosts
  VOUCHERS |o--o{ ORDERS : discounts
  SERVICES |o--o{ VOUCHERS : limits
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDERS ||--o{ PAYMENTS : settled_by
  FILES |o--o| PAYMENTS : proves
  ORDERS ||--|{ INVOICES : billed_by
  PAYMENTS |o--o| INVOICES : issues
```

`orders (location_id, event_date)` and `availability_slots (location_id, date)` are related **logically, not by foreign
key**: a slot row is created lazily the first time a date is blocked or claimed, and *no row means "open at default
capacity"*. `email_outbox` is standalone.

**18 tables:** `users` · `refresh_tokens` · `one_time_tokens` · `locations` · `availability_slots` · `services` ·
`packages` · `addons` · `service_addons` · `files` · `service_images` · `vouchers` · `orders` · `order_items` ·
`payments` · `invoices` · `email_outbox` · `audit_log`.

**The Essentials build 14 of them.** Four exist only for stories outside the plan, so each is built only with its story and
is removed from the final document otherwise: `one_time_tokens` (password reset, invite), `service_images` (U-16 images),
`vouchers` (U-18) and `audit_log` (U-22).

### 4.2 Enumerations

| Enum | Values |
|---|---|
| `user_role` | `customer`, `operator`, `admin` |
| `user_status` | `active`, `disabled` are built (Phase 1); `invited` joins if staff invitations (U-19) are built |
| `token_purpose` | `password_reset`, `invite` |
| `order_status` | `awaiting_payment`, `partially_paid`, `paid`, `cancelled`, `expired` |
| `order_source` | `web`, `staff` |
| `payment_choice` | `full`, `dp` |
| `order_item_kind` | `package`, `addon` |
| `payment_method` | `bank_transfer`, `qris`, `cash` |
| `payment_status` | `pending`, `settled`, `rejected`, `voided` |
| `invoice_status` | `issued`, `void` |
| `file_kind` / `file_visibility` | `service_image`, `payment_proof` / `public`, `private` |
| `voucher_kind` | `percent`, `fixed` |
| `outbox_status` | `pending`, `sent`, `failed` |

### 4.3 Table Specifications

Abbreviated to the columns that matter for design review. Every table has `id uuid` (except `audit_log`, `bigserial`),
`created_at`, and `updated_at` where rows change. All money columns are `bigint` rupiah with `CHECK (>= 0)`.

#### Identity

| Table | Key columns and constraints |
|---|---|
| **`users`** | `email` (**unique on `lower(email)`**), `password_hash`, `full_name`, `whatsapp` (normalised `62…`), `role`, `status`, `invited_by`, `last_login_at`. `CHECK (role <> 'customer' OR whatsapp IS NOT NULL)` |
| **`refresh_tokens`** | `user_id`, `family_id`, `token_hash` (**SHA-256 of a random 256-bit token, unique**; the raw token is never stored), `expires_at`, `revoked_at`, `replaced_by_id`, `user_agent`, `ip` |
| **`one_time_tokens`** | `user_id`, `purpose`, `token_hash` unique, `expires_at`, `used_at`. Serves both password reset and staff invite |

**As built (Phase 1).** `users` and `refresh_tokens` exist (migration `CreateUsersAndRefreshTokens`); `one_time_tokens` waits for
password reset (Phase 6), and `invited_by` for staff invitations (U-19). What the table does not show:

- Columns are `snake_case` in PostgreSQL and `camelCase` in TypeScript, through a small naming strategy
  (`src/database/snake-naming.strategy.ts`), so no column needs a `name:`.
- `password_hash` is declared `select: false` as well as `@Exclude()`: a query never loads it unless it asks, and only the
  login query does. Two independent reasons it cannot reach a response.
- The unique index on `lower(email)` is written by hand in the migration, because TypeORM cannot declare an expression
  index. The entity declares it with `synchronize: false` so that TypeORM leaves it alone. Checked by running
  `migration:generate` after `migration:run`: it reports *no changes*. The rule `CHECK (role <> 'customer' OR whatsapp IS NOT NULL)`
  is declared on the entity and matches by name.
- `refresh_tokens.user_id` cascades on delete, `replaced_by_id` is a self-reference that becomes null on delete, and
  `token_hash` is `char(64)` and unique. A token is *live*, *replaced* (rotated away), *revoked* (logout or detected theft)
  or *expired*.

#### Catalogue

| Table | Key columns and constraints |
|---|---|
| **`services`** | `slug` unique, `name`, `tagline`, `description`, `sort_order`, `is_active` |
| **`packages`** | `service_id`, `code`, `label`, `duration_hours`, `price`, `is_top_tier`, `is_active`, `sort_order`. `UNIQUE (service_id, code)` |
| **`addons`** | `code` unique, `label`, `price`, `unit`, `max_qty` (null = no fixed cap), `cap_by_duration`, `is_active` |
| **`service_addons`** | PK `(service_id, addon_id)`, `is_enabled`, `requires_top_tier` |
| **`files`** | `owner_id`, `kind`, `visibility`, `original_name`, `stored_name` (**random UUID + extension, unique**), `mime`, `size_bytes`, `sha256`, `deleted_at` |
| **`service_images`** | `service_id`, `file_id` unique, `alt`, `sort_order` |
| **`vouchers`** | `code` unique (stored upper-case), `kind`, `value`, `min_subtotal`, `max_uses` (null = unlimited), `used_count`, `service_id` (null = any), `starts_at`, `ends_at`, `is_active`. `CHECK (max_uses IS NULL OR used_count <= max_uses)` |

**As built (Phase 2).** `services`, `packages`, `addons` and `service_addons` exist (migration `CreateCatalogue`). `files`,
`service_images` and `vouchers` do not: service images are a Should item (Phase 6, item 7), so no upload code exists yet. In
code the entities are `EventService` (table `services`) and `ServicePackage` (table `packages`), so they are never mistaken for a
Nest service class or the reserved word `package`. What the table above does not show:

- Prices are `bigint` columns read through a transformer (`src/common/utils/money.ts`), because the driver returns a bigint as a
  string. A stored value that a number could not hold exactly is refused, not rounded. The API caps a price at Rp 1.000.000.000.
- `CHECK`s: price ≥ 0 (packages and add-ons), `duration_hours` from 1 to 24, `max_qty` null or at least 1. Unique and named:
  `services.slug`, `addons.code` and `(packages.service_id, packages.code)`, so the API can tell which of them a lost race broke
  (`SLUG_TAKEN`, `ADDON_CODE_TAKEN`, `PACKAGE_CODE_TAKEN`).
- **What "referenced" means for `IN_USE` (§5.1).** `packages.service_id` and `service_addons.addon_id` are `ON DELETE RESTRICT`;
  `service_addons.service_id` is `CASCADE`, because a service's rules are its own. So a service that has packages, and an add-on
  that a service still offers, cannot be deleted: the foreign key refuses and the API answers `409 IN_USE`. A rule that only records
  "not offered" (`is_enabled = false`) is not a use, and deleting the add-on removes those rules in the same transaction. A package
  can always be deleted, because nothing points at it: an order copies its code, label and price (§2.3).
- `service_addons` has a row for each add-on the admin has made a decision about. The admin screen sends every add-on each time,
  offered or not, so the "top tier only" choice survives switching an add-on off and on again.

#### Availability

| Table | Key columns and constraints |
|---|---|
| **`locations`** | `slug` unique, `name`, `daily_capacity CHECK (> 0)`, `is_active`, `sort_order` |
| **`availability_slots`** | `location_id`, `date`, `is_blocked`, `capacity_override` (null = use the city's), `note`. **`UNIQUE (location_id, date)`**. Created lazily. Its row lock is the mutex for claiming that day (§5.4) |

**As built (Phase 3).** `locations` and `availability_slots` exist (migration `CreateLocationsAndSlots`); `orders` does not, which
matters for how the calendar counts (§5.5). What the table above does not show:

- `CHECK`s: a city's `daily_capacity` is above 0, and a day's `capacity_override` is null or above 0. A day that should take nothing is
  *closed* (`is_blocked`), not given a capacity of 0, so there is one way to say it. `locations.slug` and `(location_id, date)` are
  unique and named (`locations_slug_uq`, `availability_slots_location_date_uq`).
- `availability_slots.location_id` cascades: a city's calendar goes with the city. A city that has orders cannot be deleted at all,
  because the orders' own foreign key will refuse it (RESTRICT, Phase 4), so `IN_USE` needs no code of its own here.
- `date` is a PostgreSQL `date`, and TypeORM hands it back as the text `2026-12-25`, never as a JavaScript `Date`, which a server's time
  zone could move by a day. A test checks it.
- The seed creates Surabaya (two events a day), Sidoarjo (one) and Malang (one), and closes 25 December 2026 and 1 January 2027 in
  each, so the calendar has `full` days to show before any order exists.

#### Booking

| Table | Key columns and constraints |
|---|---|
| **`orders`** | `code` unique (`FM-2026-0142`, from a Postgres sequence), `user_id` (null for staff-entered guests), `source`, `customer_name`, `customer_whatsapp`, `billing_name`, `billing_address`, `location_id`, `event_date`, `event_start_time`, `event_address`, `status`, `subtotal`, `discount_total`, `total`, `voucher_id`, `payment_choice`, **`dp_required`** (snapshot of `min(DP_MINIMUM, total)`), **`amount_paid`** (sum of settled payments), `balance_due_by`, `expires_at`, **`holds_date`**, `hold_reason`, `held_by`, `cancelled_at`, `cancel_reason` |
| **`order_items`** | `order_id`, `kind`, `ref_code`, `label`, `qty > 0`, `unit_price`, `line_total`. **Prices are copied in.** `CHECK (line_total = unit_price * qty)` |
| **`payments`** | `order_id`, `method`, `amount > 0`, `status`, `paid_on` (date), `proof_file_id`, `submitted_by`, `reviewed_by`, `reviewed_at`, `reject_reason`, `void_reason`, `voided_by`, `voided_at` |
| **`invoices`** | `order_id`, `payment_id` (null for the opening bill), `seq`, `number` unique (`FM/2026/0142/02`), `status`, `public_token` unique, `snapshot jsonb`, `issued_at`, `void_reason`. `UNIQUE (order_id, seq)` |

**As built (Phase 4).** `orders`, `order_items` and `invoices` exist, with `email_outbox` below (migration `CreateOrdersInvoicesAndOutbox`); `payments`
came in Phase 5 (below). Columns of the table above that belong to stories outside the plan are **not there yet**, and each arrives with its story: `source`
and a nullable `user_id` (U-15, staff-created orders: every order has an account for now), `voucher_id` and `discount_total` (U-18; with no voucher the
total is the sum of the lines, so `subtotal` is not stored either), `hold_reason` and `held_by` (the admin's hold, U-20), and on invoices
`public_token` (U-15). `invoices.status` and `void_reason` came in Phase 6 (below). What the table does not show:

- **The order code** `FM-2026-0142` comes from the sequence `order_code_seq`, created by hand in the migration (TypeORM cannot declare a sequence). A
  sequence is not rolled back, so a failed order still uses a number: gaps are normal. The year is the year in Jakarta.
- **Orders copy what they need.** `order_items` has no foreign key to the catalogue: an order keeps the code, label, unit price and quantity it was
  placed with, plus a `position` (the package first, then the add-ons in the order the customer listed them), so renaming or even deleting a package
  changes no order. The database re-does the multiplication: `CHECK (line_total = unit_price * qty)`.
- **The database refuses what the application should never write** (§4.4): `total >= 0`; `dp_required` between 0 and `total`; `amount_paid` between 0
  and `total`; `NOT holds_date OR amount_paid >= dp_required`; a `balance_due_by` exactly when the choice is `dp`; `status = 'cancelled'` exactly when
  `cancelled_at` is set; quantity above 0 and prices not negative on a line; `invoices.seq >= 1`. Unique and named: `orders_code_uq`,
  `invoices_number_uq`, `invoices_order_seq_uq`.
- **History is kept.** `orders.user_id` and `orders.location_id` are `RESTRICT`, as is `invoices.order_id`: an account or a city that has orders cannot be
  deleted (the city's `409 IN_USE` needs no code of its own, as Phase 3 predicted). `order_items` go with their order (`CASCADE`), though no feature
  deletes an order.
- `created_at` of an order and `issued_at` of an invoice are written from the injected `Clock`, not left to the database's `now()`, so that "newest
  first" and the hourly order limit follow the time the application believes it is, and a test can move that time.
- `orders_slot_idx` is a partial index, `(location_id, event_date) WHERE holds_date`, which is exactly the set the calendar counts (§5.5).
  `orders_user_idx (user_id, created_at)` serves "my orders" and the hourly limit; `orders_event_date_idx` serves the staff's date filters.

**As built (Phase 5)** (migration `CreatePaymentsAndFiles`). Two tables and one column are new, and what is on `orders` and `invoices` is tightened:

- **`files`**: `stored_name` (unique), `original_name`, `mime_type`, `size_bytes` (`CHECK > 0`), `uploaded_by` (`RESTRICT`), `created_at`. The row is the record; the bytes are on disk
  under `stored_name`. A file is referenced by the row that uses it (`payments.proof_file_id`), so one that nothing references can be found and removed.
- **`payments`**: `order_id` (`RESTRICT`), `method` (`bank_transfer`, `cash`, `other`), `amount` (`CHECK > 0`), `status` (`pending`, `settled`, `rejected`), `paid_on` (a Jakarta day, text),
  `proof_file_id` (nullable, `RESTRICT`), `submitted_by` (the customer who uploaded it, or the staff member who recorded it), `reviewed_by` and `reviewed_at` (null exactly while pending),
  `reject_reason` (written exactly when rejected), `created_at`. The `void_*` columns and the `voided` status came in Phase 6 (below). Three more `CHECK`s say it in
  SQL: `payments_reviewed_chk` (`status = 'pending'` exactly when `reviewed_at` is null), `payments_reviewer_chk` (a reviewer exactly when there is a review time) and
  `payments_reject_reason_chk`. Indexes: `payments_order_idx (order_id, created_at)` and a partial `payments_pending_idx (created_at) WHERE status = 'pending'`, which is the queue.
- **`invoices.payment_id`**, nullable, `RESTRICT`, unique (`invoices_payment_uq`: a payment has at most one invoice). `invoices_payment_chk` says the opening bill, and only it, has no
  payment: `(payment_id IS NULL) = (seq = 1)`. The invoice has no `status` column yet; the LUNAS mark is in its snapshot (§5.6).
- **`orders`** gained two `CHECK`s that tie the label to the money: `orders_paid_chk` (a `paid` order has `amount_paid = total`) and `orders_partially_paid_chk` (a `partially_paid` one has paid
  more than nothing and less than everything). `awaiting_payment` is deliberately *not* tied to "nothing paid": a cancel is judged by the money as well as the label, and a test relies on being able to say so.
- Deleting is `RESTRICT` throughout: an order with payments, an account that submitted one, a file that is someone's proof, and a payment that has an invoice are history and cannot be deleted.
  The tests write each bad row directly, with the API out of the way (`test/payments-database.e2e-spec.ts`).

**As built (Phase 6, voiding and expiry)** (migration `AddPaymentVoidAndOrderExpiry`).

- **`payments`** gained the status `voided` and the columns `voided_by` (`RESTRICT`), `voided_at` and `void_reason`, each written exactly when the status is `voided`
  (`payments_voided_chk`, `payments_voider_chk`, `payments_void_reason_chk`). A voided payment keeps who reviewed it and when.
- **`invoices`** gained `status` (`invoice_status`: `issued`, `void`) and `void_reason`, written exactly when void (`invoices_void_chk`).
- **`orders`** gained `orders_expiry_idx (expires_at) WHERE status = 'awaiting_payment' AND holds_date = false`, which is what the expiry sweep reads.
- The migration was finished by hand: a `CHECK` or partial index that compares with an enum value stops PostgreSQL changing the column's type, so those are dropped
  and created again around the change. It was run, reverted and run again over rows of every status.

| Table | Key columns and constraints |
|---|---|
| **`email_outbox`** | `dedupe_key` unique (nullable), `to_email`, `template`, `payload jsonb`, `status`, `attempts`, `next_attempt_at`, `last_error`, `sent_at` |
| **`audit_log`** | `actor_id` (nullable), **`actor_name` (snapshot)**, `action`, `entity`, `entity_id`, `meta jsonb`, `ip`, `created_at`. **A trigger raises on `UPDATE` or `DELETE`**, so it is append-only |

**As built (Phase 4).** `email_outbox` exists exactly as above; `audit_log` is not built (U-22). The unique `dedupe_key` is nullable, so rows without one never
collide (PostgreSQL treats nulls as different). A partial index `email_outbox_due_idx (next_attempt_at) WHERE status = 'pending'` holds only what the worker
looks for. `payload` is a snapshot, not a pointer: the mail is rendered from it at send time and never from the live database, so a retry sends what the first
attempt would have. For `order-created` the payload is the opening invoice's own snapshot plus the link to the order.

### 4.4 Integrity Rules Enforced in the Database

The application checks these too, but the database is the last line of defence and the reason a bug cannot corrupt data.

```sql
-- money adds up
CHECK (total = subtotal - discount_total)
CHECK (amount_paid BETWEEN 0 AND total)

-- an order that holds a date has either paid enough or been held by an admin with a reason
CHECK (NOT holds_date OR amount_paid >= dp_required OR hold_reason IS NOT NULL)

-- an order holds at most one unit of one day: counting is by (location_id, event_date) WHERE holds_date
CREATE INDEX orders_slot_idx ON orders (location_id, event_date) WHERE holds_date;

-- fast sweeps
CREATE INDEX orders_expiry_idx ON orders (expires_at) WHERE status = 'awaiting_payment' AND NOT holds_date;
CREATE INDEX orders_due_idx    ON orders (balance_due_by) WHERE status IN ('awaiting_payment','partially_paid');
```

**As built (Phase 4).** `total = subtotal - discount_total` is not written, because there is no discount yet: the total is the sum of the lines, and that sum is what
`order_items` checks line by line. `NOT holds_date OR amount_paid >= dp_required` is written without its `hold_reason` alternative (the admin's hold is Could).
`orders_slot_idx` exists. `orders_expiry_idx` arrived with the expiry job (Phase 6); `orders_due_idx` waits for the balance reminders, which are not built. `orders` tests try each rule
with the API out of the way, by writing the bad row directly (`test/orders-database.e2e-spec.ts`). **Phase 5** added `orders_paid_chk` and `orders_partially_paid_chk` (status agrees with the money),
the three `payments` checks, `files_size_chk` and `invoices_payment_chk` (§4.3).

---

## 5. Business Rules

This is the core of the project and the part most worth explaining in the presentation.

### 5.1 Conventions

| Topic | Rule |
|---|---|
| **Money** | Whole rupiah, `bigint` in the database, `number` in TypeScript (safe to 9×10¹⁵) via a column transformer. **No floats anywhere.** Percent discounts round **down** (`floor`) |
| **Time** | Instants are `timestamptz` (UTC). Business dates (`event_date`, `balance_due_by`, `paid_on`) are `date` and are *computed in WIB* by one helper (`todayWib()`, `addDays()`). Cron expressions run with `timeZone: 'Asia/Jakarta'` |
| **Clock** | Never call `new Date()` in business code; inject `Clock` |
| **IDs** | UUIDs, except the human-facing order code and invoice number |
| **Order code** | `FM-{YYYY}-{NNNN}` from `order_code_seq`. Gaps are normal (a rolled-back order still drew a number) |
| **Delete** | `DELETE` removes a row only if nothing references it; otherwise `409 IN_USE` and the client is told to deactivate (`is_active = false`) instead |

### 5.2 Pricing

Pricing is a **pure function** `quote(selection, catalogue, voucher, today) → Quote` in `PricingModule`. `POST /orders/quote`
and `POST /orders` call the same function, so what the customer sees is what the server charges.

**Input from the client: selection only.**
`{ serviceSlug, packageCode, addons: [{ code, qty }], locationId, eventDate, paymentChoice, voucherCode? }`.
Any other field, especially anything price-shaped, is rejected by the `ValidationPipe`.

1. **Package.** Must be active and belong to the service. Price comes from the database.
2. **Add-ons.** Each must be active and *enabled for this service* (`service_addons.is_enabled`). If `requires_top_tier`, the package must be `is_top_tier`. `qty ≤ max_qty`; if `cap_by_duration`, `qty ≤ package.duration_hours`; `qty ≥ 1`.
3. **Subtotal** = package price + Σ(add-on price × qty).
4. **Voucher** (if given): active, inside its window, `used_count < max_uses`, `subtotal ≥ min_subtotal`, service matches if restricted. `percent` → `floor(subtotal × value / 100)`; `fixed` → `min(value, subtotal)`. **One voucher per order.**
5. **Total** = subtotal − discount.
6. **Payment choice.** `dp` is allowed only if `event_date − todayWib() ≥ BALANCE_DUE_DAYS` (events closer than H-3 are paid in full). `dp_required = min(DP_MINIMUM, total)`. `balance_due_by = event_date − BALANCE_DUE_DAYS` (for `dp` only).

Every rule failure returns a specific `code` (`ADDON_NOT_ALLOWED`, `ADDON_QTY_EXCEEDED`, `VOUCHER_EXPIRED`, `DP_NOT_ALLOWED`, …),
so the UI can explain *why*, not just refuse.

**As built (Phase 4).** `quote(selection, package, offers, policy, today)` in `src/pricing/quote.ts` is a pure function: the rows and the two settings it needs
(`DP_MINIMUM`, `BALANCE_DUE_DAYS`) are passed in, and it reads nothing. `POST /orders/quote` and `POST /orders` both reach it through one private method
of `OrdersService`, so what was quoted is what is charged; a test places orders from quotes and compares line by line. Differences from the list above:

- **No voucher, no discount** (step 4): the total is the sum of the lines. A voucher arrives with U-18.
- **More rules have a code of their own, all `422`:** `PACKAGE_NOT_AVAILABLE` (switched off), `ADDON_NOT_ALLOWED` (unknown, switched off or not offered
  with this service: a customer cannot tell which), `ADDON_NEEDS_TOP_TIER`, `ADDON_QTY_EXCEEDED` (details name the limit: the tighter of `max_qty` and, for
  an add-on capped by duration, the package's hours), `ADDON_QTY_INVALID` (not a whole number of at least 1), `ADDON_DUPLICATED` (the same add-on listed
  twice would get round its limit by splitting the quantity) and `DP_NOT_ALLOWED`. An unknown service, package or city is a `404`.
- **A deposit needs a date.** `dpAllowed` is `addDays(today, BALANCE_DUE_DAYS) <= eventDate`, so an event exactly three days away may take a deposit. A quote
  without a date is still priced (the wizard shows a price before the customer has chosen one), reports `dpAllowed: null`, and refuses `dp` with
  `DP_NOT_ALLOWED`. `dp_required` is the same for either choice; what changes is `amountDueNow` (the deposit, or the whole total) and `balanceDueBy`.
- **The date is checked as well:** a quote or an order that names a city and a date goes through `AvailabilityService.assertBookable`, which is the month
  view's own judgement (§5.5), and answers `DATE_OUT_OF_RANGE` (`422`) or `DATE_UNAVAILABLE` (`409`).
- Money never leaves integers: a line is `price × qty`, the total a sum, and the database checks the multiplication again (§4.3).

### 5.3 Order Lifecycle

```
        create
          │
          ▼
   awaiting_payment ── payment settled, total not reached ──► partially_paid
     │      ▲   │                                                  │
     │      │   └── payment settled, total reached ──► paid ◄──────┘ balance settled
     │      │ reactivate (staff)
     │ 48 h │
     │ lapse│
     ▼      │
    expired─┘

   cancelled  ◄── from awaiting_payment, partially_paid or paid, by the roles in the table below
   (voiding a payment re-derives awaiting_payment / partially_paid / paid)
```

| Transition | Who | Preconditions | Side effects |
|---|---|---|---|
| → `awaiting_payment` (create) | customer / staff | Quote is valid (§5.2) | Order + items + opening invoice `/01` in one transaction; voucher use consumed; audit; emails queued. **Claims no date** |
| `awaiting_payment` → `partially_paid` / `paid` | operator, admin (via approve/record) | Payment settles (§5.4) | `amount_paid` updated; date locks if threshold reached; next invoice issued |
| `partially_paid` → `paid` | same | Balance fully settled | Next invoice issued, the last one marked **LUNAS** |
| `awaiting_payment` → `expired` | scheduler | `expires_at < now`, no hold, **no pending proof** | Voucher use restored; "expired" email |
| `expired` → `awaiting_payment` | operator, admin | Event date still in the future | New `expires_at`; audit |
| `awaiting_payment` → `awaiting_payment` (extend) | operator, admin | Reason + new deadline | `expires_at` moved; audit |
| any → `cancelled` | **customer:** `awaiting_payment` with no payment of any kind · **operator:** `awaiting_payment` or `partially_paid` · **admin:** also `paid` | Reason required for staff | Hold released; voucher use restored **only if nothing was paid**; payments already settled stay recorded (**no refunds**) |
| payment voided | admin | Reason | `amount_paid` recomputed; status re-derived; hold released if now below `dp_required` and no admin hold; that payment's invoice marked `void` |

Status is **derived**, not set freely: `deriveStatus(order, settledSum)` is a pure function (`paid` if `settledSum ≥ total`,
`partially_paid` if `> 0`, else `awaiting_payment`) used after every payment change, and unit-tested exhaustively.

**An order never expires while it holds a date, or while a customer's proof awaits verification.** Otherwise a customer who
has paid and is waiting for staff would see their order lapse.

**As built (Phase 4).** Two transitions exist: **create** and the **customer's cancel**.

- **Create** writes the order, its lines, the opening invoice `/01` and the "order created" email **in one transaction**: if any step fails none of them exists
  afterwards (tests make the invoice and then the outbox fail and look in every table). It claims no date. An order is `awaiting_payment` with
  `amount_paid = 0`, `holds_date = false`, and `expires_at` = now + `ORDER_VALID_HOURS`. The deadline is shown to the customer, in the email, on the invoice and
  on the order page. (Phase 4 did not act on it; the sweep came in Phase 6, below.)
- **Cancel** (`POST /orders/:id/cancel`, the owner only): the order row is locked (`SELECT … FOR UPDATE`), then the order must be `awaiting_payment` **and**
  have `amount_paid = 0`, else `409 ORDER_NOT_CANCELLABLE`. The money is checked as well as the label, so an order that has been paid on cannot be cancelled even if
  its status were left behind. The row lock is the same one a payment takes (Phase 5), so a payment landing at the same moment and a cancel cannot both
  go through: a test holds the row from a second connection, lets the cancel arrive, then commits a payment, and the cancel is refused. The reason is
  optional. Phase 5 added the second refusal: a cancel is also refused while a proof awaits verification (below).
- Extending, reactivating and staff cancel are not built. All five statuses exist in the database already.
- **Per-customer limit:** ten orders in any hour, counted in the database (`orders_user_idx`), else `429 TOO_MANY_REQUESTS`. It is not the rate limiter's job, since
  the throttler runs before the user is known and would count per address, and an office shares one (§6.5).

**As built (Phase 5).** Three more transitions exist, and the status is now worked out from the money.

- **`deriveStatus(total, settledSum)`** (`orders/derive-status.ts`) is a pure function: `paid` once the settled sum reaches the total, `partially_paid` for anything above zero, else `awaiting_payment`.
  It never answers `cancelled` or `expired`, which are decisions and not arithmetic. It is called after every change to a payment and nowhere else sets the status, so the label and the money
  cannot disagree; the database backs that with `orders_paid_chk` and `orders_partially_paid_chk` (§4.3).
- **Approve** (staff), **record directly** (staff) and the **customer's proof** are the transitions; §5.4 says how. An order moves to `partially_paid` and `paid` only that way.
- **A customer's cancel is refused while a proof is waiting** (`409 ORDER_NOT_CANCELLABLE`): approving it a moment after the order was cancelled would take money for an order that no longer
  exists. A *rejected* proof does not block it, because nothing was received. Both the cancel and the upload take the order's row lock, so they take turns; a test holds the row from a second connection
  with a half-written proof in it, lets the cancel arrive, commits, and the cancel is refused.
- **A cancelled order cannot be paid** (`409 ORDER_NOT_PAYABLE`), nor an expired or fully paid one.
- Not part of Phase 5: voiding and expiry (Phase 6, below), and extending, reactivating and staff cancel (not built).

**As built (Phase 6, items 1 and 2).** Two more transitions: **payment voided** and **expired**.

- **Voiding** (`PaymentSettlement.reverse`, U-20, admin only), in one transaction with the order's row locked: the payment must be `settled`
  (`409 PAYMENT_NOT_SETTLED`) and no newer invoice of the order may still be valid (`409 PAYMENT_NOT_LATEST`). The payment becomes `voided` with who, when and why;
  its invoice is marked `void`; `amount_paid` is added up again from the payments that still count; the date is released if that is below `dp_required`; and the
  status is derived again (a cancelled or expired order keeps its label). No lock on the day is needed, because a void only releases a place: a claim counting at
  the same moment still sees it taken, which can refuse someone a moment too early and can never oversell. Nothing is refunded and no email is sent.
- **Newest first** is a rule added while building. Every payment's invoice states the running total of everything received up to it, so voiding an older
  payment would leave a newer, valid invoice claiming money that no longer counts, possibly stamped LUNAS. To correct an older payment, the admin voids the newer
  ones first and staff record them again.
- **Expiry** (`OrderExpiryService`, U-23). An order that is `awaiting_payment`, holds no date, has nothing paid, is past `expires_at` and has **no proof waiting**
  becomes `expired`, and the customer is emailed in the same transaction. Each order has its own transaction: its row is locked `FOR UPDATE SKIP LOCKED` and every
  condition is checked again under the lock, so a proof or payment that arrived after the order was listed keeps it open, and two instances cannot expire it twice.
  A run takes at most 100 orders, the oldest deadline first.
- **A staff decision gives time back** (added while building): when a rejected proof or a voided payment leaves an order unpaid, its deadline becomes at least
  `ORDER_VALID_HOURS` from that moment, never earlier than it was. Without this, an order past its first deadline would expire a minute after the customer was
  invited to send another proof.
- An expired order cannot be paid, recorded on or cancelled (`409`). **Known limit:** reactivating (U-14) is not built, so a customer who transferred but never
  uploaded a proof needs a new order, and a payment dated before that order cannot be recorded on it (`PAID_ON_BEFORE_ORDER`).

### 5.4 Payments & the Date Lock (the central transaction)

**Rule (PhotoJo D12):** an unpaid order holds no date. **The date locks when verified payments reach `dp_required`.** Two
customers may order the same last slot; the first whose payment is *verified* takes it; the second's verification is
refused with `409 DATE_TAKEN`, and **no money state changes**.

**Customer-submitted proofs** create `payments(status = 'pending')` with a private proof file. **Staff-recorded** payments
are created `settled` directly. Both converge on one settling routine:

```text
settlePayment(orderId, payment, actor):                      -- single DB transaction
  1. SELECT … FROM orders WHERE id = :orderId FOR UPDATE      -- serialises everything on this order
  2. order.status must be awaiting_payment or partially_paid  else 409 ORDER_NOT_PAYABLE
     payment.status must be pending (or new + staff-recorded) else 409 PAYMENT_NOT_PENDING   -- double-approve safe
     payment.amount ≤ order.total − order.amount_paid         else 422 AMOUNT_EXCEEDS_BALANCE
  3. newPaid = order.amount_paid + payment.amount
  4. IF NOT order.holds_date AND newPaid ≥ order.dp_required:   -- this payment would lock the date
        INSERT INTO availability_slots (location_id, date) … ON CONFLICT DO NOTHING
        SELECT … FROM availability_slots WHERE location_id = :l AND date = :d FOR UPDATE   -- the mutex
        IF slot.is_blocked                                         → 409 DATE_CLOSED
        held = SELECT count(*) FROM orders WHERE location_id = :l AND event_date = :d AND holds_date
        IF held ≥ coalesce(slot.capacity_override, location.daily_capacity) → 409 DATE_TAKEN
        order.holds_date = true
  5. payment.status = settled; order.amount_paid = newPaid; order.status = deriveStatus(order, newPaid)
  6. issue invoice seq+1 (snapshot); queue emails; write audit
COMMIT   -- any thrown error above rolls back all of it, leaving the payment pending
```

Why this is correct:
- **Lock order is always order row → slot row**, so two transactions cannot deadlock each other.
- **Counting under the slot lock** is what makes it a check rather than a suggestion: without the lock, two concurrent
  transactions both read the same count, both find room, and both succeed (PhotoJo found the same hole in its manual
  path and fixed it with `SELECT … FOR UPDATE`).
- **No stored counter** means nothing can drift.
- The slot is upserted first with `ON CONFLICT DO NOTHING` so there is always a row to lock, even for a never-touched date.

**Proven by the Phase 0 spike** (`backend/test/spikes/slot-lock.e2e-spec.ts`: 7 tests, run 10 times in a row without a
failure; **deleted in Phase 5**, now that the real code and `concurrency.e2e-spec.ts` exist):
- **The race is real.** The control test removes the slot lock: two claims on a one-slot day both succeed and the day is oversold.
  That is what makes the passing tests meaningful.
- **TypeORM is enough.** `findOne(…, { lock: { mode: 'pessimistic_write' } })` inside `dataSource.transaction()` serialises
  the claims, and `createQueryBuilder().insert().orIgnore()` is the `ON CONFLICT DO NOTHING`. With the lock exactly one of two
  claimants wins, exactly two of three on a capacity-2 day, and the same holds on a day that has no slot row yet.
- **The order lock works.** Settling one order twice at the same moment counts it once (`ALREADY_HOLDING`), which is what makes
  a double-click on "approve" safe.
- **A blocked day refuses every claim** (checked with two arriving at once).
- **The isolation level must stay `READ COMMITTED`** (D13). Under `REPEATABLE READ` both claimants take the lock in turn, but
  the second counts with a snapshot taken before the first committed, so both win. Nothing errors, which is what makes it
  dangerous.
- The spike reads the capacity from `locations` in a separate, unlocked query, so it locks the slot row alone.

**Other payment operations**

| Operation | Who | Notes |
|---|---|---|
| Submit proof | customer (owner of the order) | Multipart; ≤ `MAX_PENDING_PROOFS_PER_ORDER` pending per order |
| Approve | operator, admin | Runs `settlePayment`. Emails the customer |
| Reject | operator, admin | Reason required; status `rejected`; customer emailed with the reason and may resubmit |
| Record directly | operator, admin | Same routine, created `settled`; optional proof |
| **Void** | **admin only** | Reason required; newest payment first; does §5.3's "payment voided" row |
| **Hold date without payment** | **admin only** | Reason recorded with who/when. Same slot lock and capacity check; the order then never expires (corporate clients who pay weeks later) |

**As built (Phase 5).** The recipe above is `PaymentSettlement.settle` (`payments/payment-settlement.ts`) and `DateClaims.claim` (`availability/date-claims.ts`), and it is built as written, with these differences and additions.

- **Who holds which lock, and when.** `PaymentsService` opens the transaction and locks the order row with `FOR UPDATE` (`lockOrder`), then calls `settle`; `settle` calls `claim`, which makes sure the
  day's row exists, locks it, and counts. So the order is always locked before the day, two settlements cannot wait for each other, and **the same lock** is taken by an upload, an approval, a
  rejection, a recording and a cancel: they take turns on one order. An approval reads the payment *again after* winning the order's lock, so two staff pressing "approve" on one proof cannot both act on
  a payment that was pending a moment ago: the second waits, sees it decided, and gets `409 PAYMENT_NOT_PENDING`.
- **The claim happens only for the payment that reaches the deposit.** `!order.holdsDate && newPaid >= order.dpRequired`: a payment below the deposit, or any payment after the day is held, takes no place and so
  needs none, which is why a part-payment is fine on a day that has since filled up and only the payment that would lock the date is refused (`DATE_TAKEN`).
- **A refusal leaves everything as it was.** `DATE_TAKEN`, `DATE_CLOSED` (staff closed the day), `AMOUNT_EXCEEDS_BALANCE` (other proofs were approved first and this one is now more than what is owed) and
  `ORDER_NOT_PAYABLE` all throw inside the transaction, so the payment stays `pending`, the order is untouched, and no invoice, no email and no file is left behind. Staff then reject the proof with a reason
  (the customer is told, and may order another date). A day that is full or closed shows *one* label to the public, but staff are told which it was (§5.5).
- **`settle` does the whole job**: the status (`deriveStatus`), `amount_paid`, `holds_date`, the payment's `status`, `reviewed_by` and `reviewed_at` (from the clock), the invoice (`/02`, `/03`, …; §5.6) and the
  "payment approved" email, all in the caller's transaction. Recording a payment directly builds a new `Payment` and hands it to the same `settle`, which saves it, so there is one set of rules, not two.
- **Payments carry a day, a method and a proof.** A customer's upload says how much and on which day (`paid_on`: not in the future, and not before the day the order was placed, both judged in Jakarta) and attaches a
  proof; it is always a `bank_transfer`. Staff recording a payment choose the method (`bank_transfer`, `cash`, `other`) and may attach a proof.
- **What the concurrency tests prove** (`test/concurrency.e2e-spec.ts`, 15 tests, run six times in a row without a failure): two orders for the last place approved at the same instant, twelve rounds on twelve fresh
  days, always exactly one `200` and one `409 DATE_TAKEN`; three orders on a day with two places; five on a day with three; a day nobody has touched (so there is no row to lock yet); two approvals of one
  proof; an approval racing a rejection; two proofs that together exceed the price (one `422`, and the money never passes the total). The **lock tests** hold a row from a second database connection
  so the order of events is fixed and not a matter of luck: an approval waits for whoever holds the order, then sees the order as it has become (expired) and refuses; an approval waits for whoever is
  counting the day, then counts after them and finds it full; an upload waits for the order and is refused if the order was cancelled meanwhile. Removing either lock makes them fail (§10).

### 5.5 Availability

Capacity is **per city, per day**. Effective capacity = `coalesce(slot.capacity_override, location.daily_capacity)`.

| State | Meaning | Public label |
|---|---|---|
| open | 0 holding orders, not blocked | `available` |
| partial | `0 < held < capacity` (reachable only where capacity > 1) | `half` |
| full | `held ≥ capacity`, or `is_blocked` | `full` |

**The public endpoint returns only the state label, never the count or capacity.** A raw count would tell competitors how
busy the business is (PhotoJo §5.3). Staff get real counts (`1/2`). Changing the city invalidates a chosen date: the
wizard re-queries on every location change. **A blocked date and a full date look identical to the public**.

**As built (Phase 3).** The rule is one pure function, `dateState({ held, capacity, blocked })` (`src/availability/date-state.ts`), tested over a
table of cases. Four things the table above leaves out:

- **The count of holding orders comes from outside.** Orders do not exist until Phase 4, so the calendar asks a small class,
  `DateHolds`, how many orders hold each day, the way it asks `Clock` for the time. Phase 3 binds one that always answers "none";
  Phase 4 binds one that counts rows of `orders`. The tests bind a fake that says "this day is held twice", which is how `half` and
  `full` are shown to work before anything can hold a day. The rule and the endpoint do not change when the real one arrives.
- **Only bookable dates are listed.** The month view leaves out dates before the lead time and after the horizon (§3.5, counted from
  today in Jakarta), so a page never has to guess "today" from the visitor's own clock. A month with nothing to book is an empty list.
  `bookingWindow()` (`src/availability/booking-window.ts`) is the one function that says which dates those are, and Phase 4 uses it
  to refuse an order for any other date.
- **Nothing but a label comes out.** A day is `{ date, state }` and nothing else: no count, no capacity, and not the staff's reason for
  closing a day. The tests check that, with a capacity override and a note in the data, and that a closed day and a full day are the
  same answer.
- **Two reads, not one transaction.** The slot rows and the held counts are read separately. That suits a view that only advises; the
  claim (§5.4) takes the lock and counts again.

**As built (Phase 4).** `DateHolds` is now bound to `OrderDateHolds`, which counts `orders WHERE holds_date` per `event_date` for a city and a range (through
the partial index `orders_slot_idx`) and hands the dates back as text: a raw `date` would come back as a JavaScript `Date` in the server's time zone. Nothing
else changed, as promised: the rule and the endpoint were not touched. Tests now make real orders hold days and expect `half` and `full` over HTTP (capacity 1
and 2; a day's own capacity; another city and another month never leak in). Two things follow from "an unpaid order holds no date":

- Placing an order leaves its day `available`, so two customers can both order the last place, and the first whose payment is verified (Phase 5, built) gets it. After a verified payment the calendar
  shows `half` and `full` with no change to the calendar code: `OrderDateHolds` already counted `holds_date` orders.
- `AvailabilityService.assertBookable(city, date)` is the single check "can this date be booked right now" for a quote or an order: the city must be
  switched on (`LOCATION_NOT_FOUND`), the date inside the booking window (`DATE_OUT_OF_RANGE`, `422`) and its state not `full` (`DATE_UNAVAILABLE`, `409`).
  A closed day and a full day give one answer, in the same words, as in the calendar. It is advice, like the month view: the lock in §5.4 decides.

### 5.6 Invoices

- **Opening bill `/01`** is issued when the order is created, with payment instructions (bank details from config).
- **Each settled payment issues the next number** (`/02`, `/03`, …): one document per payment, stating what was paid and
  what remains; the one that clears the balance carries **LUNAS**.
- The invoice **number is the order code with slashes plus a two-digit sequence**: `FM-2026-0142` → `FM/2026/0142/02`.
- `snapshot jsonb` freezes customer, items, totals, payments to date, balance, company details and terms. **Later price or
  company changes never alter an issued invoice.**
- Voiding a payment marks the invoice it produced `void`; the voided reason is not exposed to the customer.
- Access: the order's owner, staff, or anyone holding the unguessable `public_token` (needed for staff-entered orders whose
  customer has no account). The token view returns the frozen snapshot only.
- Output: JSON; the frontend renders a print-styled page with a "Save as PDF" button (§13, O9).

**As built (Phase 4).** Only the **opening invoice `/01`** exists, issued in the order's own transaction (`InvoicesService.issueOpening`), with
`number = order code with slashes + '/' + two digits` (`FM-2026-0142` becomes `FM/2026/0142/01`). The **snapshot** holds data and no wording (the web app writes
the labels): the number, the order code, when it was issued, the company and bank details, the customer and optional billing party, the event (date, time, city
name, address), the lines (kind, label, quantity, unit price, line total), the total, and the payment terms (choice, deposit, amount due now, balance date,
expiry). It is read back as stored: a test edits the package, the add-on and the city, even deletes the package, and the invoice does not change. Reading
is `GET /orders/:id/invoices` and `GET /invoices/:id`, for the order's owner and staff (`403` for anyone else). Voiding came in Phase 6 (below); the public-token view is not built.

**As built (Phase 5).** Each settled payment issues the next invoice, `InvoicesService.issueForPayment`, called inside the settling transaction (§5.4).

- **The number** is the highest `seq` of the order plus one, which is safe because the order's row is locked while it is worked out; `UNIQUE (order_id, seq)` is the backstop. A payment has at most one invoice
  (`invoices_payment_uq`), and only the opening bill has none (`invoices_payment_chk`). A rejected proof gets no invoice, and the opening bill is never touched.
- **The snapshot** is the opening bill's (company, customer, event, lines, total, terms) with `payment.amountDueNow` meaning *what is still owed after this payment* (0 when it was the last), plus a `settlement`
  part: the payment (amount, method, `paidOn`), every settled payment up to and including it (oldest first), the total received, the balance, and **`paidInFull`, the LUNAS mark**. Like the rest of the
  snapshot it is data and no wording. A listed invoice says `paymentId` and `paidInFull`, so the web app can show LUNAS beside it without opening it.
- **The web app** draws an invoice from its snapshot alone, as before. The opening bill says how to pay; the invoice of a payment says what was received, with the LUNAS stamp when it cleared the balance,
  and prints the same way (§9).
- Not part of Phase 5: voiding (below) and the public-token view (not built).

**As built (Phase 6).** Voiding a payment marks its invoice `void` and changes nothing else: the snapshot is never edited and the number is never used again
(the next payment takes the next one, and lists only the payments that still count). A listed invoice carries `status`, and `paidInFull` is false for a void one.
The web app stamps it **BATAL**, strikes its number through in the list and drops the LUNAS mark. The reason is not part of what the API returns for an invoice.

### 5.7 Vouchers *(Could, U-18: built only if the §11.4 checkpoints allow)*

`use` is **consumed when the order is created** (a conditional `UPDATE … SET used_count = used_count + 1 WHERE used_count < max_uses`
inside the order transaction, so two simultaneous redemptions of the last use cannot both win) and **restored when an order
expires or is cancelled with nothing paid** (§13, O13). Codes are case-insensitive, stored upper-case.

### 5.8 Contact Validation

`whatsapp`: strip non-digits; `0…` → `62…`; bare `8…` → `628…`; then require `^628[1-9][0-9]{6,11}$`. Length alone accepted
`123123123123` in PhotoJo; the operator prefix is what rejects rubbish. Landlines are excluded deliberately. Enforced twice:
in the DTO (authority) and in the form (so the customer is told before pressing the button).

---

## 6. Security Model

### 6.1 Authentication

| Item | Design |
|---|---|
| Passwords | argon2id *(O3)*; length ≥ 10 and ≥ 1 letter and ≥ 1 digit; maximum 128; never logged or returned |
| Access token | JWT, **15 min**, HS256 with a ≥ 32-byte secret from the environment; claims `sub`, `role`. Held **in JavaScript memory only** (not `localStorage`) |
| Refresh token | Opaque random 256-bit value, **7 days**, in an `httpOnly; Secure; SameSite` cookie scoped to `/api/v1/auth`. Only its **SHA-256 hash** is stored |
| Rotation & reuse detection | Each refresh issues a new token in the same `family_id` and marks the old one `replaced`. **Presenting an already-replaced token revokes the whole family** (theft signal) and returns `401` |
| Current-user check | `JwtAuthGuard` verifies the token, then **loads the user and requires `status = 'active'`**, taking the role from the database. A demoted or disabled user loses access immediately, not after 15 minutes |
| Logout | Revokes the current refresh token and clears the cookie |
| Password reset | `POST /auth/forgot-password` **always returns 202** (no account enumeration); emails a single-use, 1-hour token; `reset-password` consumes it and **revokes all the user's refresh tokens** |
| Staff invite *(Could, O18)* | Admin invites an email + role → `status = 'invited'` + single-use 72-hour token; `accept-invite` sets the password and activates. A stale invite can be deleted and re-issued |
| Brute force | `login` limited to 5/min per IP+email; generic "invalid credentials" message |
| Last-admin guard | Role change, disable or delete that would leave **zero active admins** is refused (`409 LAST_ADMIN`) in the service |

**As built (Phase 1).** What differs from, or adds to, the table above. The last-admin guard, password reset and invitations
are not built yet (they belong to U-19, U-02 and Phase 6).

- **Passwords:** argon2id with 64 MiB, 3 passes and 4 lanes (about 50 ms on the author's laptop), written out in code so a
  library upgrade cannot weaken new hashes. Logging in with an unknown email still runs a full verification against a
  throw-away hash, so the response time does not reveal which emails exist.
- **The guard:** `JwtAuthGuard` accepts only HS256, requires a UUID subject, then loads the user: `status` must be `active`
  and **the role comes from the database, not the token**. Tests show a demoted, promoted or disabled user acting with a
  still-valid token is treated according to the database.
- **Refresh:** one family per login. Rotating a token takes a row lock (`SELECT … FOR UPDATE`), so a second use of the same
  token waits and then sees it replaced. A replayed token revokes the whole family and answers `401 INVALID_REFRESH_TOKEN`,
  as do missing, unknown, expired and revoked tokens, each clearing the cookie. The revocation is committed *before* the
  error is raised (an error thrown inside the transaction would roll it back). Logout ends the whole session the token
  belongs to, and never fails.
- **Failure answers:** a wrong password and an unknown email give identical answers (`401 INVALID_CREDENTIALS`). A disabled
  account is told so (`403 ACCOUNT_DISABLED`) only after the correct password. Registration answers `409 EMAIL_TAKEN`, which
  reveals that an email is registered: the accepted trade-off of having no email verification (O5), bounded by the limit of 10
  registrations an hour per address. The database's unique index, not a pre-check, decides who wins a race for an email.
- **Limits:** login 5 a minute per address **and email** (so guessing at one account does not lock out another), register 10
  an hour per address. The rate limiter runs before the authentication guard, so a flood of requests without a token is
  throttled, not just rejected.
- **Responses:** every `/auth` response carries `Cache-Control: no-store`.
- **Known limits:** an access token is stateless, so it keeps working after logout until it expires (at most 15 minutes,
  which is why it is short). Refresh-token rows are never deleted: a cleanup job is a Should item (Phase 6).

### 6.2 Role Matrix

`customer` = registered buyer · `operator` = day-to-day staff · `admin` = owner-level. Everything not listed is denied.

| Capability | anon | customer | operator | admin |
|---|:---:|:---:|:---:|:---:|
| Browse catalogue; read availability states; health | ✅ | ✅ | ✅ | ✅ |
| Register / login / reset password | ✅ | – | – | – |
| Quote and place orders; view, cancel (unpaid) and pay **own** orders | – | ✅ | – | – |
| View any order; search/filter all orders | – | – | ✅ | ✅ |
| Approve / reject / record payments | – | – | ✅ | ✅ |
| Block/unblock dates; view real counts | – | – | ✅ | ✅ |
| Extend, reactivate, cancel orders; create orders for customers | – | – | ✅ | ✅ |
| Dashboard (read-only) | – | – | ✅ | ✅ |
| **Void a payment; hold a date without payment; cancel a paid order** | – | – | ❌ **403** | ✅ |
| Catalogue, locations, vouchers CRUD | – | – | ❌ | ✅ |
| Users: invite, role change, disable | – | – | ❌ | ✅ |
| Audit log | – | – | ❌ | ✅ |

### 6.3 Ownership & Information Disclosure

A role check is not enough: **a customer must not read another customer's order or proof.** Services enforce ownership
explicitly, and E2E tests cover each case (§10).

| Situation | Response |
|---|---|
| Customer requests an order, payment, proof or invoice that is **not theirs** | `403 FORBIDDEN` (the PDF's expected result for non-owners) |
| Customer or anonymous requests an id that does not exist | `404 NOT_FOUND` |
| Staff-only route called with a customer token | `403` |
| Any protected route with no/invalid/expired token | `401` |

*(§13, O17 notes the 403-vs-404 trade-off for enumeration; the default follows the PDF's examples.)*

### 6.4 File Uploads

| Item | Public: service images | Private: payment proofs |
|---|---|---|
| Who uploads | admin | owner of the order, or staff |
| Types (checked by **magic bytes**, not the client's `Content-Type` or extension) | JPEG, PNG, WebP | JPEG, PNG, WebP, PDF |
| Size limit | 3 MB each, 8 per service | 5 MB |
| Over limit / wrong type | `413 PAYLOAD_TOO_LARGE` / `400 INVALID_FILE_TYPE` | same |
| Stored at | `storage/public/` served statically | `storage/private/`, **never served statically** |
| Served by | static route | `GET /payments/:id/proof` after an ownership/role check, streamed with `Content-Disposition` and `X-Content-Type-Options: nosniff` |
| Stored name | random UUID + extension derived from the *detected* type; the client's filename is kept only as metadata. **No path traversal is possible** because no client-supplied string reaches the filesystem path |
| Association | `files` row referenced by `service_images` or `payments.proof_file_id` |
| Cleanup | A daily job removes files no row references |

**As built (Phase 5).** Only the private half exists (payment proofs); service images are a Should item and have no code yet.

- **The pipeline.** The proof is the `proof` part of a multipart request, held **in memory** (multer's default) under a limit of 5 MB, one file, a handful of short fields: an oversized file stops the upload with
  `413 PAYLOAD_TOO_LARGE` as it arrives, a second file or a file under another name is a `400`. Memory and not "disk storage" because the file is *judged before anything is written*: `detectFileType` reads its first bytes
  (JPEG, PNG, WebP via `RIFF…WEBP`, PDF via `%PDF-`) and anything else is `400 INVALID_FILE_TYPE`. A text file called `proof.png`, an HTML page, an SVG, a GIF, a program and an empty file are all refused, whatever
  name and `Content-Type` the client gave; a PNG called `proof.pdf` is stored and served as the PNG it is. The check is the file's own signature, not a full parse, which is enough here: it is only ever sent back with its
  detected type, `nosniff` and a policy that stops it running anything, and a person looks at it.
- **The order of refusals** is cheapest first: no file (`FILE_REQUIRED`), the wrong type, the upload limit; then, with the order locked, someone else's order (`403`), an order that cannot take a payment, a nonsense date, more than is
  owed, too many proofs waiting. The file is written to disk only once every check has passed, inside the transaction, and **taken off the disk again if the transaction fails** (a test makes the outbox fail and the file-row
  insert fail and finds nothing left).
- **The stored name** is `<random UUID>.<extension of the detected type>` in `<STORAGE_DIR>/private/`, opened with `wx` (never overwrites) and mode `0600`. No string the client sent is part of a path: its file name is kept only
  as display metadata (the upload library already strips a path from it). Reading back, a stored name that is not exactly a UUID and a known extension is treated as missing, so even a hand-edited row cannot point outside the folder.
- **Reading** is `GET /payments/:id/proof`, for the order's owner and for staff (`403` for anyone else, `401` without a token, `404` for a payment with no proof). It answers with the detected `Content-Type`, an `inline`
  disposition whose file name is made on the server (`bukti-<order code>.png`, never the client's), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, and `Cache-Control: private, no-store`.
  No static route serves the folder: the tests try eight likely addresses.
- **Not built:** the daily job that removes files no row references (a housekeeping job, Phase 6).

### 6.5 Hardening Checklist

| Threat | Control |
|---|---|
| SQL injection | ORM parameterisation; any raw SQL uses bound parameters only. Lint rule/test: no string-concatenated queries |
| XSS | JSON API; email templates escape by default; the frontend never injects raw HTML; Helmet sets CSP and `X-Content-Type-Options` |
| Mass assignment / price tampering | `whitelist + forbidNonWhitelisted`; the client cannot send `price`, `status`, `role`, `amount_paid` |
| CORS | Allow-list of the frontend origin(s) from config; `credentials: true`; no wildcard |
| Rate limiting | Global 100/min/IP. Overrides: login 5/min · register 10/h · forgot-password 5/h · quote 60/min · create order 10/h per user · proof upload 10/h per user |
| Secrets | Only in `.env` (git-ignored) with a committed `.env.example`; startup validation fails fast on missing/weak values |
| Information leakage | Error filter never returns stack traces or SQL; auth errors are generic; `passwordHash` excluded by serializer |
| Replay / double submit | Approve/reject/void are idempotent-safe (state checked under lock); order creation rate-limited |
| Free-text input | Trimmed, length-capped, control characters stripped; always escaped on output, never trusted as HTML |
| Audit | Every state-changing staff action records actor, action, entity and a reason where required |

**As built (Phase 4).** Controls added by this phase, each shown by a test that fails when the control is broken (§10):

- **Mass assignment / price tampering (R4).** `POST /orders` and `POST /orders/quote` take a selection and contact details and nothing else. A `price`, `total`,
  `status`, `userId`, `dpRequired`, `amountPaid`, `holdsDate`, `code`, `id` or `expiresAt` is `400 UNKNOWN_FIELD`, and so is a `price` slipped into an add-on line
  (`addons.0.price`); nothing is saved.
- **Broken access control (R5), orders and invoices.** Every owner-scoped read goes through one function, `assertCanSee(user, order)`: staff see any order, a
  customer only their own, and another customer's order or invoice is `403` with nothing of it in the answer. Cancelling is checked against the owner too.
  A customer's list is filtered by their id in the query, not afterwards.
- **Rate limits.** `POST /orders/quote` 60 a minute per address (`@Throttle`). Placing an order is limited per customer, ten an hour, **counted in the database**
  (§5.3): the throttler runs before the user is known, so it cannot count per user.
- **Injection and wildcards.** Search text reaches the database only as a bound parameter, and `%`, `_` and `\` in it are the characters themselves
  (`escapeLike`). Email templates escape HTML by default, so a customer name like `<script>` is shown as text, and the plain-text version keeps it as typed.
- **Information leakage.** Failures of the outbox store a cut-short reason for admins and never show it to a customer; a `500` hides its cause.

**As built (Phase 5).** Controls added by this phase, each shown by a test that fails when the control is broken (§10):

- **Malicious or oversized uploads (R7).** Magic bytes, a 5 MB cap, a random stored name, a private folder no route serves, `nosniff` and a sandboxing policy on the response, a cap of three proofs waiting per order
  (`MAX_PENDING_PROOFS_PER_ORDER`) and **ten uploads an hour per customer, counted in the database** like the order limit (the throttler runs before the user is known). §6.4.
- **Broken access control (R5), proofs.** Uploading is the customer's, on their own order only (`403` for another's, and nothing is written); reading is the owner's and staff's; deciding is staff's. Every one is a `403` test.
- **Mass assignment (R4), payments.** A request names only `amount` and `paidOn` (and, for staff, `method`): a `status`, `orderId`, `amountPaid`, `submittedBy` or `reviewedBy` is `400 UNKNOWN_FIELD`, and so is a
  `status` slipped into a rejection. The amount is converted from the text a form sends by a strict rule (plain digits only: `1e3`, `0x10`, `1.5`, `-5` and an empty box are all refused).
- **Replay and double submit.** Approve and reject check the payment's state *under the order's lock*, so a repeated or simultaneous decision is `409 PAYMENT_NOT_PENDING` and counts nothing twice.
- **The money cannot pass the price.** Checked when a proof is uploaded and again when it is approved (other proofs may have landed first), and by `CHECK (amount_paid BETWEEN 0 AND total)` last.
- **Emails written from a person's words** (a customer name, a rejection reason) are escaped in the HTML and left as typed in the text version, as before.

## 7. API

### 7.1 Conventions

- Base path **`/api/v1`**. JSON bodies except uploads (`multipart/form-data`). Swagger at `/api/docs`.
- Plural nouns; IDs are UUIDs. `/staff/**` = operator + admin. `/admin/**` = admin only.
- **Status codes:** `200` read/update · `201` create · `202` accepted (forgot-password) · `204` delete · `400` validation/file
  type · `401` unauthenticated · `403` forbidden/not owner · `404` not found · `409` conflict (`DATE_TAKEN`,
  `PAYMENT_NOT_PENDING`, `LAST_ADMIN`, `IN_USE`) · `413` file too large · `422` business-rule violation · `429` rate limited.
- **List endpoints** accept `page` (default 1), `limit` (default 20, max 100), `sort`, and the filters listed. They return
  `{ data, meta: { page, limit, total, totalPages } }`.

### 7.2 Endpoints

**Auth & profile**

| Method · Path | Access | Notes |
|---|---|---|
| `POST /auth/register` | public | email, password, fullName, whatsapp → creates a `customer`; answers `201` with the profile and no tokens (the SPA logs in straight after) |
| `POST /auth/login` | public | returns `{ accessToken, expiresIn, user }`; sets the refresh cookie |
| `POST /auth/refresh` | cookie | rotation + reuse detection |
| `POST /auth/logout` | auth | revokes the refresh token |
| `POST /auth/forgot-password` · `POST /auth/reset-password` | public | always `202` on the first |
| `POST /auth/accept-invite` | public | token + new password |
| `GET /auth/me` · `PATCH /users/me` · `PUT /users/me/password` | auth | profile and password change |

**Users (admin)**

| Method · Path | Notes |
|---|---|
| `GET /admin/users` | search `q`, filter `role`, `status`; paginated |
| `POST /admin/users/invite` | email, fullName, role → invite email |
| `PATCH /admin/users/:id` | role / status; last-admin guard |

**Catalogue**

| Method · Path | Access | Notes |
|---|---|---|
| `GET /services` · `GET /services/:slug` | public | with packages, allowed add-ons, images |
| `GET /packages` | public | `q`, `service`, `priceMin`, `priceMax`, `hours`, `sort=price\|-price\|newest\|name`; paginated |
| `POST/PATCH/DELETE /admin/services` · `/admin/packages` · `/admin/addons` | admin | `DELETE` → `409 IN_USE` if referenced |
| `PUT /admin/services/:id/addons` | admin | enable/disable add-ons, `requires_top_tier` |
| `POST /admin/services/:id/images` | admin | multipart, up to 8 files |
| `PATCH /admin/services/:id/images/order` · `DELETE /admin/services/:id/images/:imageId` | admin | reorder, remove |

**As built (Phase 2).** What differs from, or adds to, the catalogue table above:

- `GET /services` is a *summary* for drawing cards (`slug`, `name`, `tagline`, `startingPrice`, `packageCount`); the packages and the
  add-ons come with `GET /services/:slug`. Images are not built (they are a Should item).
- The admin needs reads that the table leaves out, because a switched-off service is invisible to the public routes:
  `GET /admin/services`, `GET /admin/services/:id` (the service with *all* its packages, and every add-on with this service's rule
  for it) and `GET /admin/addons`, each paginated and searchable with `q`.
- `GET /packages`: `q` is split into words (at most five), and every word must be found in the package name, the service name or
  its tagline, ignoring case. `%`, `_` and `\` in a search are the characters themselves, not wildcards. `priceMin` and `priceMax` are
  inclusive, and `priceMin > priceMax` is `400 INVALID_PRICE_RANGE`. Every sort ends with the package id, so paging never repeats
  or skips an item. Only active packages of active services appear; a service that is switched off and one that does not exist
  both answer `404 SERVICE_NOT_FOUND`, so a visitor cannot tell them apart.
- Every write rejects unknown fields (`id`, `createdAt`, a package's `serviceId`) and rejects `null` for a field that cannot be
  empty. class-validator's `@IsOptional()` waves `null` through, and it would then fail in the database as a `500`; body fields use
  `@MayBeOmitted()` instead (`src/common/validation/decorators.ts`). A `PATCH` applies only the fields that were sent
  (`onlyDefined`); `maxQty: null` is the one `null` that means something ("no cap").
- `PUT /admin/services/:id/addons` replaces the whole set in one transaction, after locking the service row, so two admins saving
  at once take turns. An add-on that does not exist is caught by the foreign key (`404 ADDON_NOT_FOUND`) and nothing changes.

**Locations & availability**

| Method · Path | Access | Notes |
|---|---|---|
| `GET /locations` | public | active cities (id, slug, name; **no capacity**) |
| `GET /locations/:id/availability?month=2026-11` | public | `[{ date, state }]` |
| `GET /staff/locations/:id/calendar?month=` | staff | real `held/capacity` per day, orders on each day |
| `PUT /staff/locations/:id/dates/:date` | staff | block/unblock with note |
| `POST/PATCH/DELETE /admin/locations` | admin | capacity edits; `DELETE` → `409 IN_USE` |
| `PUT /admin/locations/:id/dates/:date/capacity` | admin | `capacity_override` |

**As built (Phase 3).** Only the two public reads exist. The staff calendar, blocking and the admin screens for cities are Should items
(Phase 6).

- `GET /locations` answers the whole list as an array of `{ id, slug, name }`, not a page: there are a handful of cities. A city that
  is switched off is not listed.
- `GET /locations/:id/availability?month=2026-11` answers an array of `{ date, state }` for the dates of that month that can be booked
  (§5.5). `month` is required and must be written `2026-11` (years 2000 to 2099), else `400 VALIDATION_FAILED` with `INVALID_MONTH` on
  `month`. An `id` that is not a UUID is `400`. An unknown city and one that is switched off both answer `404 LOCATION_NOT_FOUND`, in
  the same words, so a visitor cannot tell them apart.

**Orders**

| Method · Path | Access | Notes |
|---|---|---|
| `POST /orders/quote` | customer | priced preview, no side effects |
| `POST /orders` | customer | creates order + opening invoice; `201` |
| `GET /orders` | customer | own; `status`, `from`, `to`, `q` (code); paginated |
| `GET /orders/:id` | owner, staff | items, payments, invoices |
| `POST /orders/:id/cancel` | owner (unpaid only) | `409` if any payment exists, settled or pending |
| `GET /staff/orders` | staff | `q` (code/name/WhatsApp), `status`, `locationId`, `eventFrom`, `eventTo`, `unpaid`, `sort`; paginated |
| `POST /staff/orders` | staff | create on behalf of a customer (optional initial payment) |
| `POST /staff/orders/:id/extend` · `/reactivate` · `/cancel` | staff | reason required |
| `POST /admin/orders/:id/hold-date` · `DELETE …/hold-date` | admin | reason required |

**As built (Phase 4).** Built: `POST /orders/quote`, `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `GET /staff/orders`,
`GET /orders/:id/invoices` and `GET /invoices/:id`. Not built: staff-created orders and `extend`, `reactivate`, staff `cancel` and the admin hold (Phase 6 and
Could), and the public invoice by token. What differs from, or adds to, the table above:

- **A quote is `POST`, answers `200`, and needs only a selection:** `serviceSlug`, `packageCode`, `addons` (optional) and `paymentChoice` (optional, `full`);
  `locationId` and `eventDate` are optional but go together (each is a `400` when the other is there). It answers the lines, `total`, `dpRequired`,
  `amountDueNow`, `dpAllowed` and `balanceDueBy`. It is customers only (`403` for staff): the matrix lets only customers quote and place orders.
- **`POST /orders` answers `201` with the order in full** (below). Besides the selection it takes `locationId`, `eventDate`, `paymentChoice`, `eventStartTime`
  (`19:00`, Jakarta), `eventAddress`, `customerName`, `customerWhatsapp` and optionally `billingName` and `billingAddress`. Text is cleaned (`CleanText`,
  `CleanMultilineText`), the number normalised (§5.8) and a date must be a real calendar day (`INVALID_DATE`; `2026-02-30` is refused, not turned into
  2 March). `null` for any field is a `400`.
- **An order in full** (`GET /orders/:id`, and the answer to create and cancel): `id`, `code`, `status`, `event` (date, start time, address, city), `contact`,
  `account` (the owner's name and email, which staff need), `items`, `total`, `payment` (choice, `dpRequired`, `amountPaid`, `balance`, `balanceDueBy`),
  `dateLocked`, `expiresAt`, `createdAt`, `cancelledAt`, `cancelReason` and `invoices`. A list entry is smaller: id, code, status, event date, city,
  package label, total, amount paid, `dateLocked`, `createdAt`; the staff's adds the customer's name, WhatsApp and payment choice.
- **`GET /orders`** (customers only; staff use their own list): newest first, `status`, `from` and `to` (the **event** date, both ends included, `from` after `to` is
  `400 INVALID_DATE_RANGE`) and `q`, part of the order code, ignoring case. **`GET /staff/orders`**: `q` splits into at most five words and every word must be
  found in the code, the customer's name or the WhatsApp number (typed as the customer wrote it, in international form, or a piece from the middle; two digits
  match nothing), plus `status`, `locationId`, `eventFrom`, `eventTo`, `unpaid` (`true` is awaiting payment and partly paid; `false` the others) and `sort`
  (`newest`, `oldest`, `event`, `-event`). Every ordering ends with the id, so paging never repeats or skips an order.
- **`403` versus `404`** (O17): another customer's order or invoice is `403 FORBIDDEN`; an id that does not exist is `404 ORDER_NOT_FOUND` or `INVOICE_NOT_FOUND`;
  an id that is not a UUID is `400`.

**Payments & invoices**

| Method · Path | Access | Notes |
|---|---|---|
| `POST /orders/:id/payments` | owner | multipart: amount, method, paidOn, proof |
| `GET /orders/:id/payments` | owner, staff | |
| `GET /payments/:id/proof` | owner, staff | authorised stream of the private file |
| `GET /staff/payments?status=pending` | staff | verification queue; `q`, `from`, `to`; paginated |
| `POST /staff/orders/:id/payments` | staff | record a settled payment directly |
| `POST /staff/payments/:id/approve` · `/reject` | staff | reject needs a reason |
| `POST /admin/payments/:id/void` | **admin** | reason required |
| `GET /orders/:id/invoices` · `GET /invoices/:id` | owner, staff | |
| `GET /invoices/public/:token` | public | frozen snapshot only; rate limited |

**As built (Phase 5).** Built: `POST /orders/:orderId/payments`, `GET /payments/:id/proof`, `GET /staff/payments`, `POST /staff/payments/:id/approve`, `POST /staff/payments/:id/reject` and
`POST /staff/orders/:orderId/payments`. Not built in that phase: `POST /admin/payments/:id/void` (Phase 6, below) and `GET /invoices/public/:token` (U-15, still not built). What differs from, or adds to, the table above:

- **`POST /orders/:orderId/payments`** is customers only (staff record payments below), multipart: `amount` (whole rupiah, as text), `paidOn` (`2026-12-03`) and the file in the field **`proof`**. There is no `method`: a customer's
  payment is always a bank transfer. It answers `201` with the payment (`id`, `amount`, `method`, `status: pending`, `paidOn`, `hasProof`, `rejectReason`, `submittedAt`, `reviewedAt`).
  Refusals: `400` (`VALIDATION_FAILED` per field, `FILE_REQUIRED`, `INVALID_FILE_TYPE`), `403` (not your order), `404`, `409` (`ORDER_NOT_PAYABLE`, `TOO_MANY_PENDING_PROOFS`), `413`, `422` (`AMOUNT_EXCEEDS_BALANCE`
  with the balance in `details`, `PAID_ON_IN_FUTURE`, `PAID_ON_BEFORE_ORDER`), `429` (ten an hour).
- **There is no `GET /orders/:id/payments`**: an order's payments come with the order itself (`GET /orders/:id` has a `payments` list, oldest first, for the owner and staff; a customer sees the rejection reason, and never who reviewed it).
  Nothing about an order's money is read before the ownership check.
- **`GET /staff/payments`** is the verification queue: paginated, `status` (`pending` unless asked otherwise), `q` (words, every one found in the order code or the customer's name), `from` and `to` (the day the money was sent,
  both ends included, `from` after `to` is `400`), and `sort` (`oldest`, the default, or `newest`; both end with the id). Each entry is the payment and the order it is for (code, status, total, paid, deposit, whether the date is
  locked, event date, city, customer and WhatsApp number).
- **`POST /staff/payments/:id/approve`** answers `200` with the payment and its order as they now are. **`…/reject`** needs a `reason` of 3 to 300 characters (cleaned like other free text). Both are `409 PAYMENT_NOT_PENDING` for a
  payment that was already decided. Approving can also be refused with `409 DATE_TAKEN`, `409 DATE_CLOSED`, `409 ORDER_NOT_PAYABLE` or `422 AMOUNT_EXCEEDS_BALANCE`, and then changes nothing (§5.4).
- **`POST /staff/orders/:orderId/payments`** is the same form plus an optional `method`, and an optional proof; it is settled at once and answers `201` like an approval.
- **Invoices** in an order's list say `paymentId` and `paidInFull`; an invoice's snapshot has the `settlement` part of §5.6.

**As built (Phase 6).** `POST /admin/payments/:id/void`: admin only (`403` for operators and customers), body `reason` (3 to 300 characters), `200` with the payment
and its order as they now are; `404 PAYMENT_NOT_FOUND`, `409 PAYMENT_NOT_SETTLED`, `409 PAYMENT_NOT_LATEST`. A payment's `status` can be `voided` (also a filter of
the staff queue) and it carries `voidedAt` and `voidReason`; the reason is `null` for a customer. Invoices carry `status`.

**Vouchers, reports, audit**

| Method · Path | Access | Notes |
|---|---|---|
| `GET/POST/PATCH/DELETE /admin/vouchers` | admin | search by code, filter active/expired; paginated |
| `GET /staff/dashboard/summary` · `/series` · `/status-breakdown` · `/top-packages` · `/due-list` · `/upcoming` | staff | `from`, `to`, `granularity=day\|week\|month` |
| `GET /admin/audit` | admin | `actor`, `entity`, `action`, `from`, `to`; paginated |
| `GET /health` | public | DB reachable |

---

## 8. Email & Background Jobs

### 8.1 The Outbox

Email is **never sent inside a request.** A business event writes a row to `email_outbox` **in the same transaction** as the
change, so a rolled-back order sends nothing and a committed order cannot lose its email. A worker (every 30 s) claims
pending rows with `FOR UPDATE SKIP LOCKED`, renders the Handlebars template, sends via SMTP, and marks `sent`. On failure
it retries with backoff (1 min → 5 min → 30 min → 2 h); after 5 attempts the row is `failed` and visible to admins.
`dedupe_key` (e.g. `balance-reminder:{orderId}:{date}`) makes reminders safe to enqueue twice.

*Why not send directly?* An SMTP outage must not fail a booking. *Why not BullMQ?* It needs Redis and adds a second
datastore to explain, with no benefit at this scale (§13, O6). Tests assert on outbox rows, with no SMTP needed.

**As built (Phase 4).**

- **Writing.** `OutboxService.enqueue(manager, email)` takes the `EntityManager` of the transaction that makes the change, so the row commits or rolls back with it. It
  is `INSERT … ON CONFLICT DO NOTHING`, so a second email with the same `dedupe_key` (`order-created:<order id>`) is dropped without an error. The template name is
  tied to its data by type (`EmailPayloads`), so a payload that does not match does not compile.
- **Sending.** `OutboxService.processDue()` runs in one transaction: it claims up to 20 pending rows that are due with `FOR UPDATE SKIP LOCKED` (a second worker
  skips the rows the first holds instead of waiting, and sends nothing twice), renders each, sends it through `MailTransport`, and marks it `sent` or records the
  failure. If the process dies half way the transaction rolls back and the rows are due again, so an email can be sent twice in that case, never zero times.
- **Failure.** The first failure waits 1 minute, the second 5, the third 30, the fourth 2 hours; the fifth marks the row `failed`, and it is never tried again. The reason
  is kept cut to 500 characters. A row that cannot be rendered (an unknown template, data missing a field) fails the same way and does not stop the others.
- **The pieces are replaceable.** `MailTransport` is an abstract class like `Clock`: the SMTP one (nodemailer, with timeouts, so a dead mail server cannot hold the
  worker's rows locked for minutes) is bound in `MailModule`, and tests bind a fake that records messages and can be told to fail. No test touches a mail server;
  the SMTP class alone is tried against a tiny SMTP server inside the test, on its own port, not against Mailpit, which is the author's inbox.
- **Templates** are Handlebars files in `src/mail/templates/` (`<name>.subject.hbs`, `.html.hbs`, `.txt.hbs`, and a shared layout), compiled in **strict mode** at
  start-up: a missing file or a field a template names that the data lacks stops the application, or fails the send, instead of printing a blank. HTML is escaped
  by default, and the subject and the text version are not HTML, so they are not escaped. The build copies the `.hbs` files into `dist/` (`nest-cli.json`).
  Rupiah and dates are written the way an Indonesian reads them (`Rp 1.400.000`, `Sabtu, 12 Desember 2026`), and times on Jakarta's clock.
- **The timer.** `TasksService.sendDueEmails()` calls `processDue()` every 30 seconds and logs a failure without throwing. `ScheduleModule` is imported only when
  `NODE_ENV` is not `test`; a test asserts that the scheduler is not even loaded, so no timer can fire in the middle of one, and calls the job directly.
  The advisory lock of §8.3 is not needed by this job: `SKIP LOCKED` already stops two instances from sending the same row.
- **Phase 5 added three more** (the rest of the Essentials' four, §8.2): *proof submitted*, *payment approved* and *payment rejected*. Each is enqueued inside the transaction that makes the change, and the payload is a snapshot,
  as for "order created". They are described after it.
- **The first email built** was "order created": to the account's address, in informal Bahasa Indonesia (O23), with the order code, the event, the lines, the total, how
  to pay (the deposit and the date of the rest, or the whole price), the bank details, the deadline, a link to the order, and the plain statement that **the date is not locked
  until the deposit is verified**. The new-order alert to staff is not in the Essentials' four (§8.2).

### 8.2 Email Events

| Event | To | Content |
|---|---|---|
| Welcome | customer | account created |
| Password reset · Staff invite | user | single-use link |
| Order created | customer | code, summary, invoice `/01`, payment instructions, the 48 h notice and "date not locked until DP" |
| New order alert | active staff | order code, date, city, total |
| Proof submitted | active staff | link to the verification queue |
| Payment approved | customer | invoice `/NN`, paid/balance, whether the date is now locked |
| Payment rejected | customer | the reason; how to resubmit |
| Order expiring (24 h left) · Order expired | customer | reactivation instructions |
| Order cancelled | customer (and staff if the customer cancelled) | |
| Balance reminder | customer | at `balance_due_by − 2 days` and on `balance_due_by` |
| Weekly sales summary | admins | last 7 days: revenue, orders, top package, unpaid balances |

**The Essentials send four emails:** order created, proof submitted (to staff), payment approved and payment rejected. The
rest of the table belongs to the Should and Could stories.

**As built (Phase 5)**: all four exist. The new three, in informal Bahasa Indonesia like the first (O23), each with its own template files:

- **Proof submitted** (`proof-submitted`): one email to *each active operator and admin* (disabled staff are skipped; with no staff, none is written and the upload still works), with the order code, the customer's name, the
  amount, the day it was paid, the event and a link to the queue (`APP_URL/staf/pembayaran`). The dedupe key is `proof-submitted:<payment id>:<staff id>`.
- **Payment approved** (`payment-approved`), to the customer, also when staff *record* a payment: the amount, **whether the date is now locked** (a green "Tanggal acaramu sudah terkunci" box, or a plain statement that it is not
  yet and what the deposit is), the order total, what has been paid and what is left, the date the rest is due for a deposit order, **LUNAS** when it was the last payment, the link to the order and the invoice number. It is written from
  the payment's own invoice snapshot, so it says exactly what the invoice froze. Dedupe key `payment-approved:<payment id>`.
- **Payment rejected** (`payment-rejected`), to the customer: the amount and day, **the reason** staff wrote (in a red box), and a link to upload a new proof. Dedupe key `payment-rejected:<payment id>`.
- A decision the date refuses sends nothing (the transaction rolled back, so the row never existed), and a repeated decision sends nothing twice.

**As built (Phase 6).** *Order expired* (`order-expired`), to the account's address: the order code, the event and the city, the deadline that passed, a link to
place a new order and one to the old order, and what to do if the money was already sent. Queued in the transaction that expires the order, dedupe key
`order-expired:<order id>`. The *expiring soon* reminder and an email about a void are not built.

### 8.3 Scheduled Jobs

`@nestjs/schedule`, `Asia/Jakarta`. Each job is a plain service method; the cron decorator is only the trigger. **Cron is
disabled when `NODE_ENV=test`.** A Postgres advisory lock around each job prevents double runs if two instances ever start. In the Essentials only the outbox worker runs; the other jobs belong to the
Should bundle (§11.1).

| Job | Schedule | Action |
|---|---|---|
| Outbox worker | every 30 s | send pending emails |
| Expiry sweep | every minute | expire eligible orders (§5.3) and queue the "order expired" email |
| Balance reminders | daily 09:00 | enqueue reminders; flag overdue in the due-list |
| Weekly summary | Monday 08:00 | enqueue admin summary |
| Housekeeping | daily 03:00 | delete used/expired tokens and unreferenced files |

**As built (Phase 6).** The expiry sweep (`TasksService.expireOrders`) runs beside the outbox worker, every minute instead of the ten first planned: its query is
served by a partial index, a deadline is then honoured to the minute, and it can be shown live. It takes no advisory lock: each order is locked with
`SKIP LOCKED` and checked again, which already stops two instances from expiring one order twice. Reminders, the weekly summary and housekeeping are not built.

---

## 9. Frontend

The course grades framework programming, and its testing section is backend-only, so the frontend is deliberately **lean but
complete enough to demonstrate every user story**. No bespoke design system. **The Essentials UI** is: login and register · catalogue · booking wizard · my orders and order detail
with proof upload · staff order list and verification queue · minimal admin forms for the catalogue. Everything else in the
table below is Should or Could.

| Area | Screens |
|---|---|
| Public | Home / catalogue (search, filters, sort, pagination) · service detail · login · register · forgot / reset password |
| Customer | **Booking wizard** (6 steps, below) · My orders (filters, pagination) · Order detail (payments, upload proof, invoices) · Profile |
| Staff | Orders (search/filter) · Order detail with actions · Verification queue · Calendar |
| Admin | Catalogue (services, packages, add-ons, images) · Locations · Vouchers · Users · Dashboard · Audit log |

**Booking wizard** (adapted from PhotoJo's six-step order window): ① package and add-ons → ② city → ③ date (calendar coloured
by state; a full date is not selectable) → ④ payment choice (with the H-3 balance date and the four payment rules shown
*before* committing) → ⑤ contact details → ⑥ confirmation (order code with a copy button, invoice link, a plain statement
that **the date is not locked until the DP is verified**). Selecting never auto-advances; only "Next" moves. Progress persists
to `sessionStorage` so a refresh does not lose it (R19). Changing the city clears the date.

**Auth in the client:** access token in memory; an HTTP interceptor calls `/auth/refresh` once on a `401` and retries; route
guards by role mirror (never replace) server checks.

**As built (Phase 1).** The access token is a module variable in `src/api/session.ts`, never in storage. A non-secret hint in
`localStorage` (`fm.session`) tells the app whether to attempt the silent refresh at start-up, so a first-time visitor causes
no failed request. `src/api/http.ts` repeats a call once after a `401` that it repairs by refreshing. **Refreshes are serialised:**
callers in one tab share a single request, and a Web Lock makes other tabs wait their turn. Without it, two tabs reloading
together present one refresh token twice, which the server rightly treats as theft (D16). The route guards (`RequireAuth`,
`RequireRole`, `GuestOnly`) decide what is shown; the API enforces the same rules on every call. The login and register forms
check the same rules as the API (password, WhatsApp) before sending, and show the API's error codes as Bahasa sentences. A
placeholder `/staf` page exists so the role guard has something to guard, until the staff screens arrive in Phase 4.

**As built (Phase 2).** `/katalog` is the catalogue (search, service, hours, price range, sort, pages), `/layanan/:slug` is one
service, and `/admin/katalog` with `/admin/katalog/layanan/:id` are the admin forms, for admins only (the guard spares others the
page; the API refuses them regardless). On the catalogue **everything the visitor chose lives in the address bar**, so a search can be
shared, bookmarked and walked back with the Back button. Typing waits 350 ms before it searches (seven keystrokes sent one request,
measured in Chrome), an answer that has been overtaken is cancelled and ignored, and nonsense typed into the address is dropped
instead of being sent. `useAsync` (`src/lib/`) is the one way a page loads data, and it keeps the previous list on screen while the
next one loads. The admin forms send what was typed and show the API's answer under the field it is about, in Bahasa Indonesia
(`problemsFrom`); typing in a field clears its complaint. A service's picture is a stand-in (`ServiceThumb`: its first letter on a
soft background) until the artwork exists (D8). Buttons, links and focus rings take the accent colour of D17 from its tokens.

**As built (Phase 3).** `/ketersediaan` (navigation: *Cek tanggal*, and a button on the home page) shows a city's month. Choose a city, step
through the months, and read each day as *tersedia*, *sebagian*, *penuh*, or a dashed box for a date that cannot be booked. The city and the
month are in the address (`?kota=surabaya&bulan=2026-12`), so a view can be shared and walked back with the Back button, and a hand-typed
city or month that makes no sense falls back to the first city and this month instead of being sent to the API. The first month is judged in
Jakarta time, the month buttons reach a year ahead (the default horizon), and while an answer is loading the grid is drawn blank rather than
with another month's states. The grid is an accessible table (a caption, abbreviated headings, every day readable as text) and holds at 390 px.
It is `MonthGrid`, written so the booking wizard's date step can reuse it in Phase 4, where it gains selection. The colours of the states are
in one table in that file, apart from the accent tokens, because they carry meaning and not branding.

**As built (Phase 4).** The wizard has **four steps**, which is the Essentials' version of the six above (the city and the date share a step, the contact details
share one with the payment choice, and the confirmation is the order page): ① package and add-ons → ② city and date → ③ payment and contact → ④ review and place.

- **`/pesan`** (customers). Selecting never moves on; only *Lanjut* does, and it stays disabled until the step can be left. Everything chosen is kept in
  `sessionStorage` (`fm.booking`, R19), checked for its shape on load, and deleted once the order exists; a refresh keeps it. A link such as
  `/pesan?layanan=photobooth-event&paket=ultimate` (the *Pesan paket ini* button on a service) preselects a package and then drops the parameters from the address.
  The name and WhatsApp number start from the account's.
- **The price is always the server's.** Each change asks `POST /orders/quote`; the page adds nothing up. A second quote asks "as a deposit?" so the page knows the deposit
  amount and the balance date without working out the rule itself; a refusal `DP_NOT_ALLOWED` disables the deposit option and says why. The limits on a quantity
  the form offers (the tighter of the add-on's cap and the package's hours) only keep it from offering what the server would refuse. Changing the package drops the
  add-ons it cannot take and cuts the rest to its limits. A date that has become full, or out of range, shows the server's sentence and a button back to the calendar.
- **Step 2 reuses `MonthGrid`** with `selected` and `onSelect`: only a day that can be booked is a pressable button; a full or closed day, and a date the server did not
  list, stay plain boxes. Changing the city clears the date and says so. The month buttons are `MonthNav`, now shared with `/ketersediaan`.
- **Step 3** shows the four payment rules *before* committing (the date locks when the deposit is verified; the rest is due by the date on the invoice; the order has a
  deadline; payment is a bank transfer to the account on the invoice), then the contact form. The contact rules are checked in the form as the API checks them (name, WhatsApp,
  `HH:MM`, address), after the first press of *Lanjut*, and typing in a field answers its complaint; a refusal the form missed is shown under its field.
- **After placing** the customer lands on `/pesanan/:id` with a box: the code (with *Salin kode*), how to pay, the deadline, that the date is not locked. The box comes from
  `history.state`, which a browser keeps across a reload, so it shows again after refreshing that page and not after opening the order from the list.
  The box now points at the upload form below it (Phase 5).
- **`/pesanan`** is *Pesanan saya*: status, event dates (`from`, `to`), part of the code, pages, all in the address bar as on the catalogue. **`/pesanan/:id`** is the order in full, with
  the cancel button while nothing is paid and a link to each invoice. **`/faktur/:id`** draws the invoice from its snapshot alone, and *Cetak atau simpan PDF* opens the browser's
  print dialog; printing hides the site's own header and footer. Staff open the same pages: **`/staf`** is now the order list (search, filters, sort, pages; it replaced the placeholder) and
  **`/staf/pesanan/:id`** is the order with the account's email and a WhatsApp link, and no cancel button.

**As built (Phase 5).** The order page gained a **Riwayat pembayaran** section, the invoice page gained the part for a payment, and staff gained the verification queue.

- **On an order** (`/pesanan/:id`, and `/staf/pesanan/:id` for staff) every payment is listed with its amount, a status badge (*Menunggu verifikasi*, *Diterima*, *Ditolak*), the method, the day it was paid, when it was
  uploaded and decided, the rejection reason in red, and a **Lihat bukti** button. While the order can still take money the section ends with a form. For a customer it is **Unggah bukti pembayaran**: the amount (suggested: what
  is needed to lock the date, else what is left, and editable), the transfer day (not past today in Jakarta), and the file. For staff it is **Catat pembayaran**: the same, plus the method, and the file is optional. The form
  checks what is cheap before sending (a file chosen, not over 5 MB, a whole amount) and shows the API's answer to the rest under the box it is about (`AMOUNT_EXCEEDS_BALANCE` under the amount, a date rule under the date).
  The cancel button is hidden while a proof is waiting, with the reason said.
- **The proof is fetched with the token, not linked.** The access token lives in memory (§9, D16), so `<img src>` or a plain link cannot send it. `requestFile` fetches the file through the same client as every other call
  (including the silent refresh after a `401`), and `ProofViewer` shows the bytes from an object URL, released when it is closed: an image in place, and a link that opens the same bytes in a new tab (which is how a PDF is read).
- **`/staf/pembayaran`** (*Verifikasi bayar*, operators and admins) is the queue: tabs for *Menunggu* (the default), *Diterima* and *Ditolak*, a search by order code or name, the day the money was sent (`dari`, `sampai`),
  and the sort, all in the address bar as on the other lists. Each entry shows the amount, the customer, the order (event, total, paid so far, the deposit, or that the date is already locked), the proof on demand, and
  **Setujui** (after a confirmation: it counts money and may lock a date) and **Tolak**, which asks for the reason first. After a decision the list is loaded again and the result is said once above it, including *that the
  date is now locked*. If the API answers `DATE_TAKEN` or `DATE_CLOSED` the entry says so, says the payment was not counted, and says to reject it with a reason and contact the customer.
- **An invoice for a payment** shows *Pembayaran diterima* in place of "how to pay": the amount, method and day, what has been paid so far and what is left, the list of earlier payments, and a **LUNAS** stamp when it cleared the
  balance. It prints like the opening bill.
- The navigation has a *Verifikasi bayar* link for staff, next to *Pesanan staf*.

**As built (Phase 6).**

- **Voiding** is on the order page, for admins only: the newest accepted payment has **Batalkan pembayaran ini**, which opens a reason box and asks once more
  before sending; an older accepted payment says to void the newer one first. A voided payment shows **Dibatalkan** (staff also read the reason), its invoice number
  is struck through with **BATAL**, the invoice page carries a BATAL stamp, and the verification queue has a *Dibatalkan* tab.
- **An expired order** says so at the top, with the deadline that passed; the customer gets a link to book again. No cancel button or payment form is offered.

**Language (D7).** All UI text and customer-facing emails are Bahasa Indonesia, kept in one strings module (`frontend/src/i18n/id.ts`)
and one set of email templates, so the copy is revised in one place. There is no i18n framework: one language (§2.2). The tone is
a default awaiting confirmation (O23).

**Artwork slots (D8).** The author supplies artwork as the UI takes shape, and every slot ships with a placeholder so nothing blocks
on art: logo / wordmark · favicon · Tompel mascot (empty states, 404, loading) · email header and footer · an optional Tompel
cursor set. SVG or WebP only; **the whole set stays within ≈ 3 MB** because the archive limit is 10 MB (R21).

---

## 10. Testing Strategy

Requirement (PDF §2.3): Jest + Supertest + `@nestjs/testing`, ≥ 70 % backend coverage via `pnpm test:cov`, E2E covering
workflows, auth, uploads, CRUD, search, errors. **Target 80 %**; Jest's `coverageThreshold` is set to 70 % **in Phase 0**
so the build fails early instead of at the end.

**As built at the end of Phase 0.** `jest.config.js` defines two projects: `unit` (`src/**/*.spec.ts`, no database) and `e2e`
(`test/**/*.e2e-spec.ts`, the real test database). `pnpm test:cov` runs both in one process, enforces the 70 % threshold once,
and exits with code 1 when a figure is below it (checked by raising the threshold to 95 %). It measured 96 % statements, 78 %
branches, 97 % functions and 98 % lines over 59 tests. The e2e project loads `test/env.ts` before every file (`NODE_ENV=test`,
the test `DATABASE_URL`, a generous rate limit) and the app ignores `.env` under `NODE_ENV=test`. `test/global-setup.ts` applies
every migration once, after checking the database name. `test/helpers/` holds `createTestApp()`, which builds the same module
and calls the same `configureApp()` as `main.ts`, and `resetDatabase()`. A `ProbeController`, registered only by tests, exercises
validation, the error shape, serialisation and the rate limit before the first real feature exists.

**As built at the end of Phase 1.** 237 tests in 18 suites (113 unit, 124 end-to-end); coverage 98.9 % statements, 82.7 % branches,
99.1 % functions, 99.5 % lines. Support added: a `FakeClock` (time frozen where the app starts and moved by the test), a
resettable rate-limit store (the production limits stay in force; each test starts from zero), user factories that hash each
password once, and a controller exposing one route per access rule. `auth.e2e-spec.ts` covers registration (rules,
normalisation, mass assignment, a registration race), login (cookie flags, claims, the stored hash, timing equalisation, the
rate limit), refresh (rotation, expiry to the second, reuse revoking the family, a disabled user), logout and the caching
header. `access-control.e2e-spec.ts` covers the role matrix; twelve kinds of bad token (another secret, expired, `alg: none`,
another algorithm, a forged payload, …); a demoted or disabled user acting with a valid token; a **sweep of every route in the
OpenAPI document** (anything not on the public list must answer `401`, anything under `/staff` or `/admin` must answer `403` to
the wrong role, so a forgotten `@Roles()` on a future route fails here); and a check that rate limiting runs before
authentication. `seeds.e2e-spec.ts` covers the seed.

*Do the tests catch real bugs?* Three deliberate breakages were tried (no row lock in `rotate()`, no family revocation on
reuse, the role read from the token instead of the database), and each made the intended tests fail. The row-lock test is
deterministic by design: it pauses a half-finished rotation and requires a second one to see its result (`reused`; without the
lock it gets `rotated`, which would mean two live sessions), because two simultaneous HTTP requests rarely overlap inside the
database. A scripted real Chrome also made 36 browser-level checks: the cookie flags as the browser reports them, nothing
token-like in storage, silent refresh on reload, 401 → refresh → retry, logout, the role guards, and two tabs reloading
together (the experiment behind D16).

**As built at the end of Phase 2.** 497 tests in 24 suites (162 unit, 335 end-to-end); coverage 99.0 % statements, 82.1 % branches,
99.5 % functions, 99.2 % lines. `catalogue.e2e-spec.ts` covers what a visitor can browse: only active things appear, the search
words, the wildcard characters, SQL-looking input, every filter and sort, the edges of paging, bad query strings.
`catalogue-admin.e2e-spec.ts` covers the admin: who may do what (and that a refused request changes nothing), every field's validation,
`null` and unknown fields, conflicts, `IN_USE`, the add-on rules, and the database's own `CHECK`s and foreign keys with the API bypassed.
`seeds.e2e-spec.ts` covers the demo catalogue (it can run again, never overwrites an admin's edits, and prices every tier and add-on rule as PhotoJo's public page does).

*Do the tests catch real bugs?* Fifteen deliberate breakages were tried, among them no row lock on the add-on rules, no transaction
around them, an unescaped `%` in a search, an inactive service leaking into the results, a price bound off by one, an unguarded foreign-key
refusal, and `null` treated as "left out"; each made the intended tests fail. A scripted real Chrome then made 68 more checks: one
search request however many keys are pressed, filters kept in the address and the Back button, no sideways scrolling at phone width,
customers and operators turned away from the admin pages without a single admin API call, and each admin form showing the API's
refusals in Indonesian.

**As built at the end of Phase 3.** 686 tests in 30 suites (257 unit, 429 end-to-end); coverage 99.1 % statements, 82.1 % branches, 99.6 % functions, 99.3 % lines.
Unit specs cover the date arithmetic (`todayWib` at 23:59 and 00:01 in Jakarta, month and year ends, leap years), the booking window and the
state rule over a table of cases. `availability.e2e-spec.ts` covers the month view over HTTP: which dates are listed (lead time, horizon, the
turn of the day in Jakarta, February in a leap year), `available`/`half`/`full` for capacities of one, two and three, a day's own capacity
raising or lowering the city's, a closed day, one city's days never showing in another's, that the response holds a date and a label and
nothing else, and every kind of bad month or city. `locations.e2e-spec.ts` covers the list of cities and what the database refuses with the API
bypassed. `booking-window-settings.e2e-spec.ts` runs the calendar with other settings, and `seeds.e2e-spec.ts` covers the cities.

*Do the tests catch real bugs?* Twenty-seven deliberate breakages were tried, among them taking "today" from the UTC clock instead of Jakarta, losing the last day of a month, making the first or the last bookable date exclusive, ignoring the lead time, `held > capacity` instead of `>=`, a closed day that is not full, ignoring a day's own capacity (or letting it only raise the city's), another city's closed days leaking in, the booking-window settings being ignored, a switched-off city keeping its calendar, the list of cities showing capacity, a day showing its count, and the calendar needing a login; each made the intended tests fail.
A scripted real Chrome then made 59 more checks, against the real API and database with a stand-in for the count of orders (which cannot exist yet): the grid's weekday columns against known calendar facts, the first bookable day, `Sebagian` and `Penuh` on the days that should show them, the city and month kept in the address and the Back button, two quick clicks ending on the right month, hand-typed addresses never reaching the API, a failed request with its retry button, a page with no city, no sideways scrolling at 390 px, and no call to a private route.

**As built at the end of Phase 4.** 1143 tests in 46 suites (387 unit, 756 end-to-end); coverage 99.3 % statements, 82.8 % branches, 99.0 % functions, 99.4 % lines. Support added:
`createShop` (a service with two packages, three add-ons with different rules and a city), `orderBody` and `quoteBody` (a valid request, which a test changes in one place),
`createOrder` (an order and its package line straight into the database), `FakeMailTransport` (records mail and can be told to fail), and `resetDatabase` also restarts the
order-code sequence. `createTestApp` always binds the fake mail server, so no test can reach SMTP.

- **Unit:** every pricing rule over tables of cases (each limit at, below and above its edge, the H-3 boundary across month and year ends and a leap year, the worked example of the
  design); the retry schedule; order codes and invoice numbers; the search words and WhatsApp fragments; the Indonesian formats; real-date and time validation; the new settings; and the
  SMTP transport against a minimal SMTP server inside the test.
- **`orders.e2e-spec.ts`** (102 tests): who may place an order; the whole order as recorded; prices copied, so editing or deleting the catalogue changes nothing; numbering, including eight
  orders at the same instant and the year taken in Jakarta; that it holds no date; the queued email; every field a client must not send, and every field that must be there, null, or
  well formed; every rule of the booking with its code; opening an order (owner, staff, a stranger, a missing id); the hourly limit at its edges.
  **`quote.e2e-spec.ts`** adds that a quote changes nothing and is exactly what the order is charged. **`orders-list.e2e-spec.ts`** covers both lists: scoping, paging that shows each order
  once even when every order has the same timestamp, each filter and sort, wildcard characters and SQL as plain text, and every bad query.
  **`orders-cancel.e2e-spec.ts`** covers who may cancel, every refusal, two cancels at once, and the row-lock test above. **`orders-atomic.e2e-spec.ts`** makes the invoice, then the outbox, fail
  and looks in every table. **`orders-database.e2e-spec.ts`** writes bad rows with the API bypassed (38 tests). **`invoices.e2e-spec.ts`** covers the snapshot, its freezing and who may read it.
  **`availability-orders.e2e-spec.ts`** is the calendar over real orders. **`mail-outbox.e2e-spec.ts`** (27 tests) covers the email as the customer reads it, escaping, rollback with the transaction,
  dedupe, due times, the back-off schedule, giving up, batches, two workers at once, a row another worker holds, and the timer.

*Do the tests catch real bugs?* Eighteen deliberate breakages were tried, one at a time, with every file restored and checked afterwards: `>=` instead of `>` on an add-on's limit, a deposit allowed one day
too late, the same add-on twice allowed, an order charged one rupiah more than quoted, no hourly limit, anyone able to open anyone's order or invoice, "my orders" showing everyone's, `%` a wildcard in a staff search, the
order's year taken from UTC, cancel without the row lock, cancel ignoring money already paid, an unpaid order counted as holding its day, a full day that can still be ordered, the outbox write ignoring the caller's
transaction, a worker that waits for locked rows, HTML not escaped in email, and one retry too many. Each made the intended tests fail. (A nineteenth, removing the guard in `retryDelayMs`, changed nothing: the
next line already returned the same answer, so it was replaced by the real breakage above.) A scripted real Chrome then made 68 checks against the real API, database and Mailpit: the link from a service preselecting
its package, the price following every change and the sum being the server's, quantities cut to their limits and add-ons dropped when the package changes, the draft surviving a refresh and vanishing after the order, only open days
pressable, the date cleared by a new city, the deposit option and its balance date, the form refusing a half-filled contact without sending anything, one `POST /orders` for one order, the confirmation with the bank
details, the invoice and its print layout, the "order created" email reaching Mailpit through the worker with its outbox row marked `sent`, a stranger and a customer turned away from staff pages, staff finding the order by name and by part of the code, the cancel after a
confirmation leaving the date available, no sideways scrolling at 390 px on the wizard's four steps and the lists, and no console error. The check created its data under a tag and removed it, and restored the order-code counter.

**As built at the end of Phase 5.** 1420 tests in 53 suites (431 unit, 989 end-to-end); coverage 99.3 % statements, 82.9 % branches, 98.5 % functions, 99.4 % lines. Support added: `test/helpers/payments.ts`
(`placeOrder` through the API, `uploadProof`, `recordPayment`, `approvePayment`, `rejectPayment`, `orderWithProof`, real file signatures, and `resetStorage` / `storedFiles` for the proof folder, which tests point at a temp directory), `clock.advanceMs`,
and the lock-test recipe (a second connection that holds a row). The Phase 0 spike was deleted: `concurrency.e2e-spec.ts` is the real thing.

- **Unit:** `deriveStatus` over a table of cases; `detectFileType` over every kind of file and near-miss (a WAV that is also RIFF, a signature cut short, HTML, SVG, GIF, a program, an empty file); the strict form-number converter.
- **`concurrency.e2e-spec.ts`** (15 tests, run six times in a row without a failure): the design's headline test, plus the lock tests of §5.4. **`payments-settle.e2e-spec.ts`** (81): who may decide, the deposit boundary, status and money,
  the calendar, `DATE_TAKEN` / `DATE_CLOSED` / `AMOUNT_EXCEEDS_BALANCE` / `ORDER_NOT_PAYABLE` leaving every table untouched, invoices and LUNAS, the emails as read, rejection, recording, and the queue.
  **`payments-submit.e2e-spec.ts`** (69): the upload (who, what is recorded, every file type and size edge, every field, every rule, the limits, the staff emails, nothing left behind on failure). **`payments-proof.e2e-spec.ts`** (17): reading a proof and where it lives.
  **`payments-database.e2e-spec.ts`** (36): bad rows written directly. **`journey.e2e-spec.ts`**: register to LUNAS through real endpoints and tokens. `orders-cancel.e2e-spec.ts` gained the proof-waiting cases, including a lock test.

*Do the tests catch real bugs?* Twenty-three deliberate breakages were tried, one at a time, with every file restored and checked by hash afterwards: the day's row not locked while it is counted, the order row not locked, approve acting on the payment as it was before the lock was won, a
full day still taking one more, a closed day still claimable, the date locking one rupiah late, every payment claiming the day again, more than is owed accepted, an unpayable order taking money, a paid order not marked paid, no LUNAS, any file accepted as a PDF, the client's file name used as the stored name, a stored
name pointing outside the folder followed, one proof or one upload too many, a payment day in the future accepted, the day an order was placed judged in UTC, disabled staff still emailed, anyone able to read anyone's proof, a proof sent without its sandboxing policy, the queue showing the wrong status, and a cancel that ignores a waiting
proof. Each made the intended tests fail. (A twenty-fourth, removing the explicit `nosniff` header, changed nothing: Helmet already sends it on every response, so it was an equivalent mutant and was replaced by the policy header above.) A scripted real Chrome then made 59 checks against the real API, database and Mailpit:
the form refusing a missing file, one over 5 MB and a fraction without sending anything; a text file called `palsu.png` refused by the server in Bahasa; an amount above the balance shown under its box; a good proof listed as waiting, the order unchanged and the cancel button gone;
the proof shown from a blob fetched with the token; a stranger and a customer turned away; staff approving one proof (the date locked, the calendar now showing it full) and being refused on the other (the day was taken, the card says what to do, the order untouched); a reason required to reject; recording cash locking a date;
the first payment's invoice `/02` and the order paid with `/03` stamped LUNAS; the emails (proof submitted to staff, approved twice, rejected) reaching Mailpit through the worker; no sideways scrolling at 390 px; no console error. The check created its data under a tag and removed it, including the proof files on disk, and restored the order-code counter.

**As built with Phase 6, items 1 and 2.** 1507 tests in 56 suites (445 unit, 1062 end-to-end); coverage 99.3 % statements, 82.9 % branches, 98.6 % functions, 99.4 % lines.

- **`payments-void.e2e-spec.ts`** (38): who may void; what may be voided and every bad body; the money, the status, the date given back and taken by another order; the new deadline; the invoice
  (void, unchanged, reason not exposed, number not reused); newest first, judged by when a payment was accepted; what staff and the customer are told; all or nothing when the invoice write
  fails; two admins at once, and a lock test.
- **`tasks.e2e-spec.ts`** (27): expiry to the second; the email as sent; what never expires; a rejected proof's new deadline; the checks under the lock; a locked order skipped, not waited for;
  two sweeps at once; a failing order not holding back the others; batches, including a full batch of orders with waiting proofs.
- **`order-deadline.spec.ts`** (14, unit) covers the two pure rules, and `payments-database.e2e-spec.ts` gained eight tests of the new `CHECK`s.
- Four older tests, which compare a whole response, were updated for the new fields (`status` on an invoice; `voidedAt` and `voidReason` on a payment).

*Do the tests catch real bugs?* Twenty-one deliberate breakages were tried, one at a time, with every file restored and checked by hash: a pending payment voided, an older one voided while a newer counts, a void invoice still blocking an older
payment, the date not released, voided money still counted, the status not derived again, the invoice left valid, no new deadline after a void or after a rejection, operators allowed to void, the customer shown the reason, a void invoice
still LUNAS, the order not locked, either re-check in the sweep removed, the sweep waiting for a locked order or taking no lock, orders with proofs filling the batch, no batch limit, expiry at the very deadline, and a decision shortening a
deadline. Each made the intended tests fail. A scripted real Chrome then made 28 checks against the real API, a scratch database and Mailpit: an operator offered no way to void and refused by the API; the admin's button only on the newest
payment; a missing reason refused; the order, invoice, calendar and queue after each void; what the customer sees and does not see; the running scheduler expiring an overdue order and the email arriving; no sideways scrolling at 390 px; no
unexpected console error.

### 10.1 Lifecycle (PDF §2.3.4)

| Hook | Does |
|---|---|
| `beforeAll` | Build the module with `Test.createTestingModule`, create the app, call the **same `configureApp()` as `main.ts`**, init; assert the DB name ends in `_test`; run migrations once (`globalSetup`) |
| `beforeEach` | `TRUNCATE … RESTART IDENTITY CASCADE`; seed a minimal catalogue and cities; create a customer, an operator and an admin through the real service and obtain tokens; set a fixed `Clock` |
| `afterAll` | Close the app and DB connection; remove files written under a temp storage directory |

E2E runs `--runInBand` against one database (TRUNCATE between tests), so there is no cross-test interference (§13, O16).

### 10.2 Test Files

| File | Covers |
|---|---|
| `journey.e2e-spec.ts` | **Full journey** (built in Phase 5, through the real endpoints and real tokens): register → login → browse → availability → quote → create order → upload proof → staff approves → date locks → next customer sees `full` → invoice `/02` → outbox rows → customer sees `paid` |
| `auth.e2e-spec.ts` | Register (valid / duplicate / weak password / bad WhatsApp); login; refresh rotation; **reuse detection revokes the family**; logout; forgot/reset; `401` and `403` matrix |
| `users-rbac.e2e-spec.ts` | Invite/accept; role change; disabled user loses access immediately; **last-admin guard** |
| `catalogue.e2e-spec.ts` | CRUD; search `q`; filters; sort; pagination bounds; `404`; `409 IN_USE` on delete |
| `payments-submit.e2e-spec.ts`, `payments-proof.e2e-spec.ts` (built in Phase 5; there are no service images yet) | `201` valid · `401` no token · `403` another customer uploading · `400` wrong type (incl. a `.png` that is really text) · `413` oversize · private proof forbidden to other customers · path-traversal filename harmless |
| `availability.e2e-spec.ts` | The month view: which dates are listed; `available` / `half` / `full` for capacity 1, 2 and 3 and for a day's own capacity; blocked = full; public response contains no counts or reasons; bad months and cities |
| `locations.e2e-spec.ts` | The list of cities (active only, ordered, no capacity); what the database refuses with the API bypassed |
| `booking-window-settings.e2e-spec.ts` | The calendar with `MIN_LEAD_DAYS=0` and `MAX_HORIZON_DAYS=30` |
| `pricing.spec.ts` (unit) | Every rule in §5.2; rounding; `dp` forbidden inside H-3; table-driven |
| `orders.e2e-spec.ts` | Create `201` / missing fields `400` / **client-sent `price` rejected** / unknown package `404`; get `200`/`403`/`404`; cancel as owner `200`, non-owner `403`, after payment `409`; list filters + pagination |
| `payments-settle.e2e-spec.ts`, `payments-database.e2e-spec.ts` (built in Phase 5), `payments-void.e2e-spec.ts` (built in Phase 6; hold is not built) | Submit; approve; reject; double-approve → `409`; amount over balance `422`; partial → paid; date locks exactly at `dp_required`; **void** by admin `200` / operator `403`; hold date (admin) |
| **`concurrency.e2e-spec.ts`** (built in Phase 5) | **Two orders for the last slot, both approved with `Promise.all`: exactly one succeeds, the other gets `409 DATE_TAKEN`, and held count = capacity.** Also: two simultaneous approvals of one payment; last voucher use redeemed twice |
| `invoices.e2e-spec.ts` | Numbering `/01`, `/02`…; snapshot unchanged after a price edit; void on payment void; public token |
| `vouchers.e2e-spec.ts` | CRUD; window, usage cap, restore on expiry/cancel |
| `tasks.e2e-spec.ts` (built in Phase 6 for expiry; the outbox is in `mail-outbox.e2e-spec.ts`) | Call jobs directly with a fake clock: expiry (skips orders with pending proof or a hold), reminders, weekly summary, outbox retry/backoff, dedupe |
| `dashboard.e2e-spec.ts` | Aggregates match seeded fixtures; operator read-only; WIB day boundaries |
| `audit.e2e-spec.ts` | Entries written in-transaction; admin-only; filter; **update/delete rejected by the trigger** |

Unit specs cover the pure code that carries the money: `pricing`, `deriveStatus`, `phone`, `wib-time`, `money`.
Test data comes from small factories, using realistic buffers for uploads (real PNG bytes, not empty strings). Test files for
unbuilt stories are not written, and are removed from the list above in the final version of this document.

### 10.3 PDF Example Scenarios → Tests

| PDF scenario | FotoMpel test |
|---|---|
| Upload with auth → `201` | admin uploads a service image; customer uploads a proof |
| Upload without auth → `401` | both endpoints |
| Non-image → `400` | text file renamed `.png` |
| Oversize → `413` | 3 MB + 1 service image; 5 MB + 1 proof |
| Create with valid data → `201` | create order / package / voucher |
| Create with missing fields → `400` | order without `eventDate` |
| Get existing → `200`; missing → `404` | order, package, invoice |
| Update as owner → `200`; as non-owner → `403` | cancel own order vs someone else's |
| Delete as owner → success (here `204`) | voucher, package |
| Search with filters + pagination → `200` | `/packages`, `/orders`, `/staff/orders` |

---

## 11. Roadmap & Phases

**Principles.** (1) Every phase ends with something that runs and can be demonstrated on its own. (2) **Riskiest logic early:**
the date-locking transaction is spiked in Phase 0, before anything depends on it. (3) **Tests are written in the phase
that creates the code**, never saved for the end. (4) Backend and its UI slice ship together, so the demo script grows as
the project does. (5) **Essentials first:** only the Must stories are built until the pace gates (§11.4) show time that is
genuinely ahead of plan.

> **Estimates.** A **dev-day is about six focused hours.** The figures assume AI assistance for scaffolding while the author
> writes and understands the core logic personally (R2). They are planning figures with roughly ±25 % uncertainty, not
> promises. The deadline is Mon 21 Dec 2026, 23:59:59 (D4); the author's real availability (Q9) is what drives the calendar.

### 11.1 Phases

**The plan: the Essentials (Must stories).** The numbering skips 6 and 7 on purpose: those two phases are the optional Should bundle and the unplanned Could stories, described below this table, and they kept their numbers when the plan was cut to the Essentials so that every reference to them elsewhere stays valid. Hardening and submission is Phase 8 and is part of the plan.

| Phase | Delivers | Stories | Backend d | Frontend d | Total d |
|---|---|---|---|---|---|
| **0 — Foundation & lock spike** | Nest scaffold, Docker Compose (Postgres ×2, Mailpit), validated config, TypeORM + migrations, `configureApp`, error filter, Swagger, Jest E2E harness with coverage gate, factories, **a throw-away spike proving the slot-lock approach with two concurrent transactions**; React + Vite shell with routing | – | 2 | 0.5 | 2.5 |
| **1 — Auth & RBAC** | Register, login, refresh rotation + reuse detection, logout, global guards, RBAC decorators, seeded staff accounts; login and register screens, token interceptor, route guards | U-01 | 2 | 1 | 3 |
| **2 — Catalogue** | Services / packages / add-ons CRUD, search, filter, sort, pagination; catalogue page and minimal admin forms | U-03, 16 | 1.5 | 1 | 2.5 |
| **3 — Availability** | Seeded cities with capacity, lazy slots, the public state view (`available` / `half` / `full`); the month grid | U-04 | 1.5 | 0.5 | 2 |
| **4 — Pricing & orders** | Pure pricing, quote, create order (order code, snapshot, opening invoice `/01`), my orders, cancel, staff order search; **email outbox, worker and the "order created" template**; booking wizard (4 steps), my-orders and staff-order screens | U-05, 06, 07, 09, 11 | 3 | 2 | 5 |
| **5 — Payments & date lock** | Proof upload with private serving, approve / reject, **`settlePayment` with row locks**, per-payment invoices, concurrency tests, payment emails; the upload form and the staff verification queue | U-08, 12 | 3 | 1.5 | 4.5 |
| **8 — Hardening & submission** | Coverage ≥ 70 % (target 80 %), security checklist (§6.5) walked line by line, seed demo data, README, final design-doc pass (unbuilt stories removed), packaging, **video**, `youtube.link` | – | 3.5 (combined) | | 3.5 |

**Total ≈ 23 dev-days.** The Essentials cover all five core technical requirements: CRUD REST (U-16, U-06), email (order
created, proof submitted, payment approved or rejected), file upload (U-08), JWT auth with RBAC (U-01) and search,
filter and pagination (U-03, U-07, U-11), with **11 user stories** where the PDF asks for 6.

**Phase 6, the Should bundle (optional).** Built only with time that is actually ahead of plan, **in this order**:

| # | Item | Story | d |
|---|---|---|---|
| 1 ✅ | Void a payment (admin only; the operator gets `403`). **Built 2026-12-01** | U-20 (first half) | 0.5 |
| 2 ✅ | Expire unpaid orders after 48 h, with the email. **Built 2026-12-01** | U-23 | 1 |
| 3 | Password reset by email | U-02 | 0.8 |
| 4 | Staff cancel, extend and reactivate | U-14 | 1 |
| 5 | Staff calendar: block / unblock dates, real counts | U-13 | 1.5 |
| 6 | Balance-due reminders | U-24 | 0.7 |
| 7 | Several images per service | U-16 (images) | 1 |
| 8 | Cities and capacity admin screen | U-17 | 0.5 |

**Phase 7, the Could stories (not planned):** U-10 profile edit · U-15 staff-created orders · U-18 vouchers · U-19 staff
management and invite · U-21 dashboard · U-22 audit log · U-25 weekly summary · U-26 live updates · admin hold-date
(U-20, second half) · artwork polish beyond placeholders.

Any Should or Could story that is not built is removed from the submitted version of this document (§2.1).

### 11.2 Calendar to the Deadline

**Due Mon 21 Dec 2026, 23:59:59** through NZ LMS, as one file of at most 10 MB (D4). From Tue 27 Oct that is 55 days.
**Internal target: submit Fri 18 Dec.** An LMS upload, an unlisted YouTube video that is still processing, or a packaging
mistake must not be allowed to decide the outcome (R21).

**The author's availability (Q9, 2026-10-27):** a job Monday to Thursday that leaves **1–2 hours** a day for the project; one
class on Friday, otherwise mostly free; weekends partly taken by events; no exams known.

| Scenario | Weekly pattern | Hours | Dev-days / week | By Fri 18 Dec (≈ 7.4 weeks) |
|---|---|---|---|---|
| Event-heavy: no free weekend | 2 h × 4 + Friday 6 h | ≈ 14 | ≈ 2.3 | ≈ 17 |
| **The answers taken literally** | 1.5 h × 4 + Friday 5 h + one weekend day 6 h | ≈ 17 | ≈ 2.8 | ≈ 21 |
| **What the Essentials need** | 2 h × 4 + Friday 6 h + one full weekend day 6 h | ≈ 20 | ≈ 3.3 | ≈ 25 |

The earlier, broader plan (≈ 38 dev-days) fits none of these rows, which is why the plan is the Essentials (≈ 23). **They fit
only at ≈ 3.3 dev-days a week.** At the literal 2.8 they need the cut ladder (§11.4, rungs 1–5) from the start (Q10).

Calendar at 3.3 dev-days a week (Mon–Thu 2 h each, Friday 6 h, one weekend day 6 h; Tue 27 Oct is day 1). Phases 6 and 7 are optional and have no row here; they use only time that is ahead of this calendar (§11.1):

| Phase | Plan d | Cumulative d | Planned finish | Demonstrable on that date |
|---|---|---|---|---|
| 0 ✅ | 2.5 | 2.5 | Sat 31 Oct | **Built 2026-10-27.** Compose stack up; E2E harness and coverage gate green; lock spike proven |
| 1 ✅ | 3 | 5.5 | Sat 7 Nov | **Built 2026-10-27.** Register, login, silent refresh, `401` / `403` matrix |
| 2 ✅ | 2.5 | 8 | Fri 13 Nov | **Built 2026-10-29.** Catalogue CRUD; search, filter, sort; `409` on deleting a referenced row |
| 3 ✅ | 2 | 10 | Mon 16 Nov | **Built 2026-11-03.** Pace gate A: a city's month with correct states; no counts in the public response |
| 4 ✅ | 5 | 15 | Fri 27 Nov | **Built 2026-11-16.** Wizard → order + opening invoice → "order created" email in Mailpit; order history; staff order search |
| 5 ✅ | 4.5 | 19.5 | Sat 5 Dec | **Built 2026-11-17, ahead of the calendar.** Proof → approve → date locks → next customer sees `full`; concurrency test green. **Pace gate B: feature freeze** |
| 8 | 3.5 | 23 | Sat 12 Dec | **Code freeze.** Coverage and security pass, README, packaging dry-run, video recorded |
| Slack | ≈ 2.3 | – | Mon 14 – Fri 18 Dec | Video uploaded, **submit Fri 18 Dec.** Sat 19, Sun 20 and Mon 21 Dec stay spare |

Phase 8 in detail: Mon 7 – Thu 10 Dec coverage and the security checklist; Fri 11 Dec README, design-document pass and a
packaging dry-run; Sat 12 Dec record the video. The slack covers a re-record and about two weekends lost to events.

### 11.3 Phase Definitions of Done

A phase is done when its stories can be demonstrated live **and** its tests are green with coverage not below the gate.

| Phase | Done when |
|---|---|
| 0 | `pnpm test:e2e` passes against `fotompel_test` with a trivial test; `pnpm test:cov` fails if coverage < 70 %; the spike shows two concurrent transactions on one slot resolving to exactly one winner |
| 1 | A customer registers, logs in, refreshes silently and logs out; every protected route returns `401` without a token and `403` for the wrong role; a reused refresh token revokes its family |
| 2 | An admin creates a service with packages and add-ons; a visitor finds it by search, price filter and sort; deleting a referenced row returns `409 IN_USE` |
| 3 | A visitor sees a city's month with correct states (capacity 2 shows `half`); the public response contains no counts |
| 4 | A customer completes the wizard and receives an order code, an opening invoice and an email; a tampered `price` is rejected; the order list filters and paginates; another customer's order is `403` |
| 5 | A customer uploads a proof; staff approve; the date locks at exactly `dp_required`; the next customer sees it `full`; `concurrency.e2e-spec.ts` passes repeatedly; a fake PNG is `400`, an oversize file `413`, another customer's proof `403`; the payment emails appear in Mailpit |
| 6 (each item) | Ships with its tests; nothing from the bundle is merged without them |
| 8 | Fresh clone → `docker compose up` → seed → README steps work; coverage meets the target; the archive is ≤ 10 MB (target under 5 MB); the video covers every shipped story |

### 11.4 Pace Gates & Cut Ladder

**Pace gates.** Log hours, divide by 6, and compare the cumulative dev-days every Sunday evening with the target for the pace
the Essentials need (3.3 a week):

| Sunday | 1 Nov | 8 Nov | 15 Nov | 22 Nov | 29 Nov | 6 Dec | 13 Dec |
|---|---|---|---|---|---|---|---|
| Cumulative target (d) | 3.0 | 6.3 | 9.7 | 13.0 | 16.3 | 19.7 | 23.0 |

Rules:
- **More than 1.5 dev-days behind at any gate → take the next rung of the ladder at once**, not at the next gate.
- **Gate B (Sat 5 Dec) is the feature freeze.** Nothing new starts after it. Should items may use only time that is genuinely
  ahead of the cumulative target, and **Phase 8 starts no later than Mon 7 Dec** whatever the state of the bundle.

**Cut ladder** (top-down; each rung leaves a coherent product; the savings are estimates):

| # | Cut | Saves (d) |
|---|---|---|
| 1 | Admin catalogue forms → demonstrate catalogue CRUD in Swagger | 0.7 |
| 2 | Month grid → a plain list of dates with state badges | 0.4 |
| 3 | Per-payment invoices → the opening invoice plus one "paid" invoice | 0.6 |
| 4 | Booking wizard 4 steps → 3 | 0.4 |
| 5 | "Payment rejected" email | 0.3 |
| 6 | Customer cancel (U-09) as API only | 0.3 |
| 7 | Staff order list UI → Swagger | 0.7 |

Rungs 1–5 save ≈ 2.4 d, bringing the Essentials to ≈ 20.6, which just fits the literal 2.8 a week (≈ 21 by 18 Dec). Rungs 6–7
(≈ 1 d more) are the last resort.

**Never cut:** the date-lock transaction and its concurrency test · server-side pricing · the RBAC matrix and its `401` / `403`
tests · payment-proof upload with validation · the E2E journey · the emails for order and payment. These *are* the project.

### 11.5 Submission Checklist (PDF §1.3 and the LMS)

☐ Source code, no secrets, `.env.example` present · ☐ `README` with run and test steps · ☐ Coverage report ≥ 70 % ·
☐ This document updated to match what was built (unbuilt stories removed) · ☐ Video: **live demo of each user story,
explanation of the source code, face visible throughout** · ☐ Uploaded to YouTube as **unlisted** and opened in a private
window to confirm it plays · ☐ `youtube.link` file containing the URL · ☐ **One archive, ≤ 10 MB.**

**Packaging (the LMS accepts a single file of at most 10 MB):**

- Build the archive from a **committed, clean tree** with `git archive --format=zip -o fotompel-submission.zip HEAD`. It contains
  only tracked files, so `node_modules/`, `.env`, `storage/` uploads, `coverage/` and build output cannot leak in or inflate it.
  **A `.gitignore` must exist before the first line of code is committed.**
- Commit `pnpm-lock.yaml` so the grader's `pnpm install` reproduces the same dependencies. Commit no binaries beyond a few small
  images; seed images are generated or tiny.
- **Check the archive's size at the end of every phase** (target under 5 MB, artwork at most 3 MB of it), not on the last day.
- **Dry-run on Fri 11 Dec:** unzip into an empty folder, follow only the README (`pnpm install`, `docker compose up`, migrate,
  seed, run the tests), and confirm it works with no files from the working copy.
- `youtube.link` sits at the archive root. Upload the archive to NZ LMS by **Fri 18 Dec**, then confirm the LMS shows it.


---

## 12. Risks & Mitigations

| # | Risk | Likelihood | Impact | Mitigation | Caught by |
|---|---|---|---|---|---|
| **R1** | **Scope exceeds the time available.** 26 stories, 18 tables, full UI, solo | **High** | Unfinished core, or a rushed demo | Tiered stories; the plan is pre-trimmed to the Essentials, ≈ 23 dev-days (§11.1); weekly pace gates and a pre-agreed cut ladder (§11.4); vertical slices so something always runs; feature freeze after Phase 5 | Phase Definitions of Done |
| **R2** | **I cannot explain code I did not write.** The video is graded on understanding the *concepts*: on 2026-11-24 the professor said it is enough to explain what needs explaining and to show real understanding, without going through every line. The brief itself still asks for a live demo of every user story and an explanation of the source code | **Medium** | Marks lost despite working software | Hand-write or fully walk through the core (auth, pricing, `settlePayment`, guards); keep dependencies few (custom guard over Passport, hand-written magic-byte check); keep a short `NOTES.md` of "why" per module; rehearse the video concept by concept (problem, solution, proof), starting with the date lock | Phase reviews; video rehearsal |
| **R3** | **Double-booking under concurrent requests.** The central technical risk | Medium | Two customers promised one slot | Order-row then slot-row `FOR UPDATE`; count under the lock; DB `CHECK`s; spike in Phase 0; `concurrency.e2e-spec.ts` run repeatedly | Phase 0 spike ✅; Phase 5 ✅ (the claim is `DateClaims`, settled by `PaymentSettlement`; fifteen concurrency tests run six times in a row without a failure; removing either lock, or counting before the lock, made them fail) |
| **R4** | **Price tampering** via the API | High if unmitigated | Invoices for Rp 1 | Selection-only input; `forbidNonWhitelisted`; one pure pricing function used by quote and create; explicit test | Phase 4 ✅ built: ten kinds of client-sent field are `400 UNKNOWN_FIELD` (and a price in an add-on line); a test compares every quote with the order placed from it; breaking the sum made five tests fail (§10) |
| **R5** | **Broken access control (IDOR):** a customer reads another's order, invoice or proof | Medium | Privacy breach, bank details exposed | Ownership checks in services (not only guards); private storage with authorised streaming; a `403` test for every owner-scoped route | Phase 4 ✅ for orders and invoices (one `assertCanSee`, `403` tests for open, list, invoice and cancel; breaking it made tests fail); Phase 5 ✅ for proofs (upload, read and decide each have `401` / `403` tests, and breaking the check made them fail) |
| **R6** | **Refresh-token theft or replay** | Low-medium | Account takeover | httpOnly cookie, rotation, reuse detection that revokes the family, short access TTL, hashed storage, user status checked per request | Phase 1 ✅ built, and checked by breaking each control on purpose (§10) |
| **R7** | **Malicious or oversized uploads** | Medium | Stored malware, disk exhaustion, path traversal | Magic-byte detection, size caps, random stored names, per-order pending cap, private directory, `nosniff`, rate limits | Phase 5 ✅ for proofs (§6.4: magic bytes, 5 MB, random names, private folder, `nosniff`, three waiting per order, ten an hour, all tested); Phase 6 if service images are built |
| **R8** | **Timezone and date-boundary bugs.** H-3, "today", expiry and the dashboard's days differ between UTC and WIB | **Medium-high** | Wrong deadlines; a booking refused or allowed a day off | One `wib-time` helper; `date` columns for business dates; injected `Clock`; table-driven tests at 23:59 and 00:01 WIB; cron `timeZone` set | Phase 3 ✅ for the helper and the calendar (tested at 23:59 and 00:01 in Jakarta, in unit tests and over HTTP); Phase 4 ✅ for H-3 (the boundary tested across month and year ends and a leap year) and for the order code's year taken in Jakarta; Phase 6 (cron) still to come |
| **R9** | **Money bugs**: rounding, float drift, partial payments | Medium | Wrong totals, unbalanced invoices | Integer rupiah, `floor` rule, `CHECK` constraints, `deriveStatus` unit-tested exhaustively, snapshots | Phase 4 ✅ for pricing and snapshots (integer rupiah everywhere, the database re-checks every line and the total's bounds, an invoice survives a price edit and a deleted package); Phase 5 ✅ for payments (`deriveStatus` and the `CHECK`s that tie the status to the money; the amount is checked at upload and again at approval; two proofs that together exceed the price are one `422`) |
| **R10** | **Tests run against the wrong database** and wipe real data | Low | Data loss | Separate `_test` database; refusal to run unless the name ends in `_test`; **never point anything at PhotoJo's Supabase project** | Phase 0 |
| **R11** | **Coverage discovered below 70 % at the end** | Medium | Requirement missed | Threshold enforced from Phase 0; tests are part of each phase's Definition of Done | Every phase |
| **R12** | **Email failure or flakiness during the demo** | Medium | Embarrassing, not fatal | Outbox with retry; Mailpit locally; a pre-recorded fallback; test with a stub transport | Phase 6; pre-recording check |
| **R13** | **Windows/native tooling problems** (argon2 prebuilds, Docker Desktop, line endings) | Medium | Lost days in Phase 0 | Verify the toolchain on day 1; fallback to `bcryptjs` and a locally installed Postgres; `.gitattributes` for LF. **Phase 0 result:** Docker, pnpm 12, Jest, the TypeORM CLI, Vite and headless Chrome all work on the author's Windows machine. The one surprise was NestJS 12 (D11). **Phase 1 result:** `argon2` runs from its bundled Windows prebuild (about 50 ms a hash, install script denied), so the bcrypt fallback was not needed; `@nestjs/jwt` needed the same ESM-avoiding version pin as Nest (D14) | Phase 0 |
| **R14** | **PhotoJo client material or secrets leak** into the repository or video: bank account, address, copy, `.env`, prices that are not public | Medium | Breach of a client's trust; a public YouTube video cannot be fully retracted | Fictional accounts and company data; the catalogue copies only what PhotoJo's public service page already shows (names, tiers, prices, add-on rules; the author's decision of 2026-11-16, O22) and its descriptions are written fresh; nothing copied from PhotoJo's repo; `.env` git-ignored; scrub the screen before recording; artwork is author-provided (D8), and PhotoJo's client-branded files stay out | Phase 8 review |
| **R15** | **Frontend time sink**: the least-graded part eats the schedule | **Medium-high** | Less time for tests and the core | Off-the-shelf UI kit; no custom design system; every screen justified by a user story; backend-first within each phase | Phase budgets |
| **R16** | **Scheduler misbehaves**: runs during tests, or twice | Low | Flaky tests, duplicate emails | Cron disabled under test; jobs are plain methods; row locks with `SKIP LOCKED`; `dedupe_key` | Phase 6 ✅ for expiry: no timer is loaded under test, and two sweeps at once expire an order once and write one email |
| **R17** | **Complexity is judged lower than hoped** | Medium | Smaller bonus | The pre-approval pitch was skipped (D10), so there is no early signal and §1.5 is the only complexity argument: lean into the concurrency, state machine and RBAC depth rather than feature count, and make them visible in the video | Not caught early; accepted |
| **R18** | **A pending proof races with expiry**: the customer has paid, the sweep expires the order | Medium | Customer paid and the order lapsed | Sweep skips orders with a pending payment and checks again under the order's row lock; a rejected proof gives a new deadline; explicit tests. Reactivation (the backstop first planned) is not built | Phase 6 ✅ built: removing either check, or the lock, makes tests fail (§10) |
| **R19** | **Wizard state lost mid-flow** (refresh, accidental close) | Medium | Abandoned booking | Persist to `sessionStorage` per step; nothing server-side exists until the final step | Phase 4 ✅ built: the draft survives a refresh and is deleted once the order exists (checked in Chrome) |
| **R20** | **Capacity assumption wrong** (a city can really serve more) | Medium | Real demand refused | Capacity is data (`locations`, per-date override), not code | Phase 3 ✅ built: a test shows a day's own capacity overriding the city's |
| **R21** | **The submission fails at the last hour.** The archive is over 10 MB, contains secrets or `node_modules`, lacks `youtube.link`, or the YouTube video is still processing; the LMS is slow near the deadline | Medium | A late or invalid submission despite finished work | Build the archive with `git archive` from a clean commit (§11.5); check its size every phase; artwork at most 3 MB as SVG/WebP (D8); submit Fri 18 Dec, three days early; dry-run "unzip, follow the README" on Mon 14 Dec | Every phase; Phase 8 |
| **R22** | **The pace the plan needs (≈ 3.3 dev-days a week) is above what the author's schedule literally gives (≈ 2.8).** A job Monday to Thursday, a Friday class and weekends taken by events, with December possibly a busy event month | **High** | The Essentials do not fit, and the pressure lands on tests and the video | Front-load the hard phases; weekly pace gates and the cut ladder decided in advance (§11.4); nothing new after the Gate B feature freeze; the ≈ 2.3 days of slack cover about two lost weekends | Pace gate every Sunday |

---

## 13. Open Decisions

### 13.1 Questions for the author

These need an answer from you. Answers marked **before Phase 0** change what gets built first.

| # | Question | Why it matters | Recommendation | Needed by |
|---|---|---|---|---|
| ~~**Q1**~~ | ~~What is the submission and presentation deadline?~~ | — | ✅ **Resolved 2026-10-27 (LMS page): Mon 21 Dec 2026, 23:59:59, one file ≤ 10 MB** (D4). §11.2 is rebased on it | — |
| ~~**Q2**~~ | ~~Will you ask the lecturer to confirm the custom project and its complexity?~~ | — | ✅ **Declined 2026-10-27 (author, D10).** No early feedback; §1.5 stands as the document's own complexity case (R17) | — |
| ~~**Q3**~~ | ~~Which frontend framework?~~ | — | ✅ **Resolved 2026-10-27 (author): React**, with Vite and TypeScript (D5) | — |
| ~~**Q4**~~ | ~~Is Docker Desktop available?~~ | — | ✅ **Resolved 2026-10-27 (author): yes, it works** (D6) | — |
| ~~**Q5**~~ | ~~UI and email language~~ | — | ✅ **Resolved 2026-10-27 (author): Bahasa Indonesia** for the UI and customer-facing emails (D7). Code, API and this document stay in English | — |
| **Q6** | **Which scope?** Full design ≈ 41–53 dev-days · the earlier baseline ≈ 38 · **Essentials ≈ 23** | R1, R22: your schedule gives ≈ 2.8 dev-days a week (§11.2), so only the Essentials come close | **Essentials**, with the Should bundle only from time that is genuinely ahead of plan (§11.1) | Before Phase 0 |
| ~~**Q7**~~ | ~~Mascot and brand assets~~ | — | ✅ **Resolved 2026-10-27 (author, D8):** the author provides the artwork as the UI takes shape; placeholders until then. Still worth a quick search that no business already trades as "FotoMpel" before a logo is finalised | — |
| ~~**Q8**~~ | ~~Repository~~ | — | ✅ **Resolved 2026-10-27 (author, D9):** `X02/` is a git repository. A private remote as a backup is optional and can be added any time. Commit per phase | — |
| ~~**Q9**~~ | ~~How much time a week?~~ | — | ✅ **Answered 2026-10-27 (author):** a job Monday to Thursday that leaves 1–2 h a day; Friday has one class and is mostly free; weekends partly taken by events; no exams known. That is ≈ 2.8 dev-days a week (§11.2), and §11 is re-planned on it | — |
| ~~**Q10**~~ | ~~Can you lift the pace to ≈ 3.3 dev-days a week, or start on the cut ladder?~~ | — | ✅ **Answered 2026-10-27 (author):** the roadmap stands and the author will work as fast as possible. So the plan aims for 3.3 a week, tracked at the Sunday pace gates (§11.4). Whether December is a busy event month was not answered, and it remains the main risk to the back half of the plan (R22) | — |

### 13.2 Technical decisions (defaults proposed)

Each default stands unless you change it by the "needed by" phase (D3).

| # | Decision | Options | Recommendation | Needed by |
|---|---|---|---|---|
| **O1** | ORM | TypeORM · Prisma · MikroORM | **TypeORM**: native `pessimistic_write` locking for §5.4, widely used with Nest. Prisma has better typing but needs raw SQL for `FOR UPDATE` | Phase 0 |
| **O2** | Refresh-token transport | httpOnly cookie · JSON body + `localStorage` | **httpOnly cookie** scoped to the auth path; access token in memory only. ✅ **Built in Phase 1** (D15) | Phase 1 |
| **O3** | Password hashing | argon2id · bcrypt · bcryptjs | **argon2id**; fall back to bcrypt/bcryptjs if native builds fail on Windows (R13). ✅ **Built in Phase 1**: argon2id, no fallback needed | Phase 1 |
| **O4** | Roles | customer + operator + admin · add superadmin | **Three roles.** PhotoJo's fourth tier split owner from developer, which has no equivalent here. ✅ **Built in Phase 1** | Phase 1 |
| **O5** | Email verification at registration | none · required before booking | **None in v1**; password reset still proves mailbox ownership. Add as a stretch. ✅ **Built as decided** (registration answers `EMAIL_TAKEN`, §6.1) | Phase 1 |
| **O6** | Email delivery | direct send · DB outbox · BullMQ + Redis | **DB outbox + scheduler** (§8.1) | Phase 1 |
| **O7** | Real SMTP for the demo | Mailpit only · Gmail app password · Brevo / Resend free tier | Mailpit for dev/test; a real provider only for the recorded demo | Phase 6 |
| **O8** | Payment confirmation | customer proof + staff verify · staff-record only · Midtrans sandbox | **Proof + verify.** A Midtrans sandbox (signed webhook, idempotency key) is a worthwhile stretch because `method` already allows it, but it is not planned. ✅ **Built as proof + verify** (Phase 5): a customer's proof, staff's approve or reject, and staff may also record a payment directly | Phase 5 |
| **O9** | Invoice output | print-styled HTML · server PDF (pdfkit) | **HTML + "Save as PDF"** (PhotoJo's D-m); PDF only if time remains. ✅ **Done**: the invoice of each payment prints like the opening bill, with the LUNAS stamp on the last | Phase 5 |
| **O10** | Image processing | none · `sharp` resize/WebP | **`sharp`** for service images if it installs cleanly; PhotoJo found unoptimised uploads silently hurt performance | Phase 6, with service images (no image code exists yet) |
| **O11** | Private file serving | authorised streaming endpoint · signed URLs | **Streaming endpoint**: simplest to explain and test. ✅ **Done** (Phase 5): `GET /payments/:id/proof`, after an ownership check, with the detected type and `nosniff`; the web app fetches it with the access token | Phase 5 |
| **O12** | Pagination | offset (`page`/`limit`) · cursor | **Offset**: matches the PDF's wording. ✅ **Built in Phase 2** (`page` up to 10 000, `limit` up to 100) | Phase 2 |
| **O13** | Voucher consumption | at order creation · at first verified payment | **At creation, restored on expiry/cancel with nothing paid** (§5.7). Not built: vouchers are Could (U-18), and the order table has no voucher columns yet | Phase 4 |
| **O14** | Real-time slice | none · SSE for calendar and queue | **None** unless Phases 0–7 finish early | Phase 8 |
| **O15** | API documentation | Swagger · none | **Swagger**, since it doubles as a demo tool | Phase 0 |
| **O16** | Test isolation | TRUNCATE + `--runInBand` · rollback per test · DB per worker | **TRUNCATE + in-band**: needed because the locking tests must commit real transactions | Phase 0 |
| **O17** | `403` vs `404` for another user's resource | `403` (PDF's example) · `404` (hides existence) | **`403`**, matching the PDF's examples. UUIDs are not guessable, so enumeration risk is low | Phase 4 |
| **O18** | Staff accounts in the MVP | seed only · invite flow | **Seed an admin in Phase 1**; the invite flow (U-19) is a Should. ✅ **Done:** `pnpm seed` creates an admin, an operator and two customers (fictional, README lists them) | Phase 1 |
| **O19** | Deployment | none (local Compose) · cloud | **Local only**; deployment is not a deliverable | – |
| **O20** | Repo structure | two folders · pnpm workspace | **Two plain folders**, each with its own `package.json`; no monorepo tooling to explain | Phase 0 |
| **O21** | Frontend styling | Tailwind CSS · a component library · plain CSS | **Tailwind** plus a small set of hand-made components, to keep dependencies explainable | Phase 0 |
| **O22** | Seed data | fictional catalogue · PhotoJo's public prices | First **fictional** (R14); **changed by the author on 2026-11-16 to follow PhotoJo's public service page**: Photobooth Event, Videobooth 360 and iPadbooth Event, each in three tiers (Classic 2 h, Moderate 3 h, Ultimate 4 h; Rp 2.800.000 / 3.500.000 / 4.000.000 for the first two, Rp 1.800.000 / 2.100.000 / 2.500.000 for the iPadbooth), and four add-ons with the page's rules (projector Rp 700.000, one unit; extra hours, keychains and magnets Rp 500.000 an hour, at most the package's hours, and the extra hours only on Ultimate; the 360 booth offers only the extra hours). The page's fourth service, Photobox, is left out: it is sold per full day (1 or 3 days), and an order here is one event date. A package label carries its booth type (*Photobooth Classic*) because three services share the tier names and an invoice line shows only the label. Still fictional: three cities (capacity 2 / 1 / 1), one admin, one operator, two customers. ✅ **Built** (`pnpm seed`); `seeds.e2e-spec.ts` quotes every tier and each add-on rule through the API | Phase 0 |
| **O23** | Tone of the Indonesian copy | informal *kamu* · formal *Anda* | **Informal, friendly *kamu***, in the spirit of PhotoJo's voice; fixed in the strings module and the email templates before Phase 4. ✅ **Done in Phase 4**: informal *kamu* in the UI and in the order email | Phase 4 |
| **O24** | Which payment may be voided | any · only the newest that still counts | **Newest first** (Phase 6): every payment's invoice states a running total, so voiding an older payment would leave a newer invoice untrue. Relaxing it later means voiding or re-issuing the newer invoices too | Phase 6 |
| **O25** | The deadline after a staff decision leaves an order unpaid | unchanged · at least a full validity period from now | **Extended** (Phase 6): otherwise the sweep would expire an order just after the customer was asked for another proof | Phase 6 |

---

*End of document. Phases 0 and 1 were built on 2026-10-27, Phase 2 on 2026-10-29, Phase 3 on 2026-11-03, Phase 4 on 2026-11-16 and Phase 5 on 2026-11-17, and voiding and expiry (Phase 6, items 1 and 2) on 2026-12-01; Phase 8 (hardening and submission) is next.*
