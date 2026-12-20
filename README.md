# Business Dialer — CRM & Browser Calling Platform

A custom CRM and web-based US dialer for a small sales team (1 admin + 4 agents
initially), built as a **modular monolith**: one NestJS API, one Next.js web
app, PostgreSQL as the system of record, Redis for background jobs.

> **Status: SDR calling CRM built (CRM phases 1–7).** Calling needs
> `SIGNALWIRE_PROJECT_ID`, `SIGNALWIRE_TOKEN`, `SIGNALWIRE_SPACE_URL` and, for
> the company caller ID, `SIGNALWIRE_PHONE_NUMBER` (E.164) in `backend/.env`.
> SignalWire credentials never reach the browser: the API mints a short-lived
> per-user token. On a trial account, calls only reach verified numbers.

## What it does

| Area | Summary |
|---|---|
| Roles | **Admin**, **Manager** (leads teams; per-manager permissions such as importing leads, buying or assigning numbers, managing scripts and tasks), **SDR** (shown as "SDR", stored as `AGENT`). Managers see their teams' people and leads; SDRs see the leads assigned to them. |
| Lead lists | CSV/Excel import with preview, column mapping, custom fields, duplicate detection (by phone, company-wide), campaign + time zone, single or round-robin assignment; organised by year → month → week ("January — Week 1"). |
| Views | Spreadsheet view (editable cells, custom columns, filters, sorting, bulk actions, show/hide columns) and Kanban board (drag and drop, configurable cards). Both edit the same data. |
| Stages | Per-campaign pipeline stages with colours and a meaning (open / booked / won / lost / do-not-contact). |
| Calling | Lead screen with three tabs (lead & calling, activity, tasks & appointments): dialer with outbound-number choice, mute, hold, keypad, timer; script and objection handling; quick notes; editable contact and decision-maker details. Every call is logged. |
| After the call | Outcome (10 options) → stage → none / callback at the prospect's local time / task → **Save & next lead** from the queue. |
| Queue | Due and overdue callbacks first, then new leads, then retries; only within the campaign's calling hours in the prospect's time zone; do-not-contact and closed leads are skipped. |
| Time zones | US Eastern/Central/Mountain/Pacific plus exceptions (Arizona, Hawaii, Alaska, split states) and Pakistan. Callbacks are entered in prospect time and stored as instants (DST handled); every reminder shows prospect time and PKT. |
| Tasks | Personal, team and admin-assigned tasks; priority, deadline, reminder, checklist, daily/weekly/monthly recurrence; Today / Upcoming / Overdue / My / Team / Completed views. Reminders are in-app notifications, toasts and optional desktop alerts. |
| Phone numbers | Search and buy local numbers through SignalWire, import owned numbers, assign them to SDRs (a number can be shared), see who is on a call now, usage, talk time and estimated cost; release numbers (history is kept). SDRs without an assigned number keep using the company line. |
| Calendar | Closers with weekly hours, free-slot booking from the lead screen, reschedule and cancel, prospect time zone; double bookings are blocked by a database exclusion constraint. Google Calendar sync is not built yet (needs OAuth credentials). |
| Dashboards | SDR (own numbers vs. daily target), manager (team), admin (company + phone costs); today / week / month; Reports page with CSV export. |

Not built: Google Calendar sync, call recording, inbound calls, subscription billing.

## Repository layout

```
.
├── backend/                NestJS 12 API (ESM, TypeScript), port 4000
│   ├── prisma/             schema.prisma + migrations
│   ├── prisma7.config.ts   Prisma CLI config (reads DATABASE_URL from .env)
│   ├── src/
│   │   ├── config/         env schema (Zod), validated at startup
│   │   ├── database/       PrismaService (single client, pg connection pool)
│   │   ├── health/         /api/health (liveness), /api/health/ready (readiness)
│   │   ├── common/         cross-cutting code (global exception filter, ...)
│   │   ├── bootstrap.ts    HTTP setup shared by main.ts and e2e tests
│   │   └── main.ts
│   └── test/               e2e tests
├── frontend/               Next.js 16 (App Router, React 19, Tailwind 4, shadcn/ui), port 3000
│   └── src/
│       ├── app/            routes, layout, providers, error boundary
│       ├── components/ui/  shadcn/ui components
│       ├── features/       one folder per business area (system/ so far)
│       └── lib/            public config, API client
└── docker-compose.yml      local PostgreSQL 18 + Redis 8
```

Business modules (auth, contacts, leads, calls, telephony, …) are added one
phase at a time as separate Nest modules and `features/` folders. Empty
placeholder folders are not created ahead of time.

## Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | ≥ 22.12 | `node -v` |
| npm | ≥ 10 | `npm -v` |
| PostgreSQL | 16+ (18 recommended) | via Docker *or* a local install |
| Docker Desktop | optional, for `docker compose` | `docker info` |

## First-time setup

```bash
# 1. Database + Redis (Docker). Skip if you use a local PostgreSQL instead.
docker compose up -d
docker compose ps            # wait until both show "healthy"

# 2. Backend
cd backend
cp .env.example .env         # then edit if your DB differs from the default
npm install                  # also runs `prisma generate`
npm run db:status            # confirms Prisma can reach the database

# 3. Frontend
cd ../frontend
cp .env.example .env.local
npm install
```

**Using a local PostgreSQL instead of Docker:** create a database and a user,
then point `DATABASE_URL` in `backend/.env` at it, for example
`postgresql://USER:PASSWORD@localhost:5432/business_dialer?schema=public`
(use the port your server listens on).

### Local database on drive D (current dev machine setup)

Drive C: is full, so development uses a dedicated PostgreSQL 18 server
whose data lives on D:. It uses the PostgreSQL binaries already installed in
`C:\Program Files\PostgreSQL\18\bin`, and is separate from the Windows
PostgreSQL service on port 5000.

| | |
|---|---|
| Data directory | `D:\.dev-data\postgres18` |
| Server log | `D:\.dev-data\postgres18.log` |
| Address | `localhost:5432` (localhost only), timezone UTC |
| Database / user | `business_dialer` / `dialer` (dev password, as in `backend/.env.example`) |

```powershell
# start (detached: closing the terminal does not stop it)
powershell -ExecutionPolicy Bypass -File scripts\db-start.ps1
# stop
powershell -ExecutionPolicy Bypass -File scripts\db-stop.ps1
```

It does **not** start automatically after a reboot: run `db-start.ps1` first.

How it was created (only needed again on a new machine):

```powershell
$bin = 'C:\Program Files\PostgreSQL\18\bin'
& "$bin\initdb.exe" -D D:\.dev-data\postgres18 -U dialer --pwprompt `
    --auth=scram-sha-256 --encoding=UTF8 --locale=C
# then append to D:\.dev-data\postgres18\postgresql.conf:
#   port = 5432 / listen_addresses = 'localhost' / timezone = 'UTC'
powershell -ExecutionPolicy Bypass -File scripts\db-start.ps1
& "$bin\createdb.exe" -h localhost -U dialer business_dialer
```

npm's cache can also go to D: so installs don't need space on C:
`$env:npm_config_cache = 'D:\.dev-cache\npm'` before `npm install`.

## Running

Two terminals:

```bash
# Terminal 1: API on http://localhost:4000/api
cd backend && npm run start:dev

# Terminal 2: web app on http://localhost:3000
cd frontend && npm run dev
```

## Verifying Phase 1

| Check | Command / URL | Expected |
|---|---|---|
| API liveness | `curl http://localhost:4000/api/health` | `200 {"status":"ok",...}` |
| DB readiness | `curl -i http://localhost:4000/api/health/ready` | `200` with `"database":{"status":"up"}`; `503` if PostgreSQL is unreachable |
| Prisma ↔ DB | `cd backend && npm run db:status` | connects without error; until Phase 2 adds the first migration it reports "No migration found" (exit code 1), which is expected |
| Web app | open http://localhost:3000 | "System status" page; API card *Operational*; Database card *Operational* once the DB is up |
| Backend tests | `cd backend && npm test && npm run test:e2e` | all pass (e2e needs no DB) |
| Frontend tests | `cd frontend && npm test` | all pass |
| Type/lint | `npm run typecheck` / `npm run lint` in each app | no errors |

## Environment variables

**Backend (`backend/.env`, server-only):** see `backend/.env.example`.
Validated at startup by `src/config/env.schema.ts`, so the API refuses to
start with a malformed value. `JWT_SECRET` becomes required in Phase 2 and the
`SIGNALWIRE_*` variables in Phase 6. They are placeholders: never commit real
values.

**Frontend (`frontend/.env.local`, public):** only `NEXT_PUBLIC_API_URL`.
Anything prefixed `NEXT_PUBLIC_` is inlined into the browser bundle, so
**no secrets or telephony credentials ever go in the frontend**.

## Useful scripts

| Backend | |
|---|---|
| `npm run start:dev` | API with watch mode |
| `npm run build` / `npm run start:prod` | compile to `dist/` and run it |
| `npm test` / `npm run test:e2e` | Vitest unit / e2e |
| `npm run db:migrate -- --name <name>` | create + apply a migration (dev) |
| `npm run db:deploy` | apply migrations (production) |
| `npm run db:generate` | regenerate the Prisma client |
| `npm run db:studio` | browse data |

| Frontend | |
|---|---|
| `npm run dev` | dev server on :3000 |
| `npm run build` / `npm start` | production build / serve |
| `npm test` | Vitest + Testing Library |

## Technical decisions (Phase 1)

- **Prisma 7.10 (stable), not `latest`.** npm's `latest` tag points at a Prisma 8
  release candidate. Prisma 7 uses a driver adapter (`@prisma/adapter-pg`), so the
  connection pool is node-postgres, sized by `DATABASE_POOL_MAX` (default 10).
- **Vitest instead of Jest.** NestJS 12 and this project are ESM-only, and Jest's
  ESM support is still experimental. Vitest has the same `describe/it/expect` API.
- **Readiness excludes telephony.** A provider outage must not take the CRM
  offline, so `/api/health/ready` checks only the database (Redis joins when queues
  arrive).
- **No third-party telemetry.** The NestJS scaffold's Observe module was
  removed. Logs are structured JSON (`LOG_FORMAT=json`) with credential redaction.
- **Security baseline:** helmet headers, CORS limited to `FRONTEND_URL`, a global
  rate limit (`THROTTLE_LIMIT` per minute), and one error shape for all API errors.
