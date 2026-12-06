# Beauty Store — project context for Claude Code

Portfolio project: a production-grade B2C beauty & cosmetics store for Egypt (EGP),
built by a junior developer who wants to understand every decision.
All planning is approved. Source of truth is the `docs/` folder.

## Documents (read before working on a task)

| File | Contents |
| --- | --- |
| `docs/prd.md` | Requirements (ST-, AD-, BE-, NFR-), user flows, decision log D-001 to D-157 |
| `docs/architecture.md` | Components, monorepo layout, module layers, environments, free-tier limits |
| `docs/database-design.md` | 41 tables, constraints, transactions and locking (section 5) |
| `docs/api-contracts.md` | Every endpoint, permissions, error codes, idempotency, rate limits |
| `docs/security-and-testing.md` | Threats TH-01..16, security checklist, test cases T-*, traceability matrix |
| `docs/roadmap.md` | Phases 4 to 13, tasks, acceptance criteria, definition of done |
| `docs/progress.md` | Current phase, task status, branches (keep updated) |

If a document and the code disagree, stop and ask; don't silently pick one.
Never change an approved decision without asking; record changes in the decision log.

## How we work (D-139)

The developer writes and runs the code. Claude's role is to:
1. **Explain** the task, the concepts and the approach, citing requirement and test IDs.
2. Let the developer **build** it. For security-critical code (sessions, password hashing,
   webhook verification, the order transaction, refunds) provide a reference implementation
   and walk through it line by line.
3. Help write **tests first for failure cases**.
4. **Review** the branch against the definition of done, explaining each comment.

Explain in plain language. Don't write large amounts of code unasked. Prefer small steps.

## Stack (verified versions)

- npm, one package, no workspaces or Turborepo (D-143, D-155); Node 22+
- Next.js 16.4 (App Router), one app with two addresses (D-155); React 19; TypeScript 5 strict
- Tailwind CSS 4 (logical, RTL-safe classes only: `ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-`, `text-start`)
- Prisma 7.10 with the PostgreSQL driver adapter; Supabase (PostgreSQL + Storage)
- Zod schemas in `src/shared` define every request/response; OpenAPI generated from them
- Paymob (behind `PaymentProvider`), Resend (behind `EmailSender`), Sentry, Vercel Hobby
- Tests: Vitest, Testing Library, Playwright + axe, Lighthouse CI, k6

Next.js 16 changed some APIs: check `node_modules/next/dist/docs/` and `AGENTS.md`
before relying on memory or tutorials.

## Layout

```
src/app/(store)/        storefront pages, own root layout (http://localhost:3000)
src/app/(admin)/admin/  dashboard pages, English + Arabic RTL (http://admin.localhost:3000/admin)
src/app/api/v1/...      thin route handlers
src/proxy.ts            address guard: which address serves which paths (D-155)
src/modules/            business modules: route/page → service → repository
src/platform/           db, auth, errors, logging, adapters, address-guard
src/shared/             Zod schemas, types, constants (no imports from the rest of src/)
src/i18n/ messages/     dashboard translations
prisma/                 schema, migrations, seed
```

The storefront and the dashboard are one app on two addresses (`STOREFRONT_URL`, `DASHBOARD_URL`);
the guard answers 404 to anything on the wrong or an unknown address. Pages and route handlers call
services; they never import repositories, `@/platform/db` or `@/generated/*`. Dashboard pages check
the staff session and permission before calling a service. Business logic never lives in route or
page files. Modules call each other's services, never repositories.

## Non-negotiable rules

- **R-001** Payment status changes only through verified, idempotent webhooks or a
  server-side status lookup, never from the browser.
- **R-002** The server recalculates every price and total; clients send IDs and quantities.
- **R-003** Every permission is enforced in the API (named permissions, D-126).
- **R-004** Never store or handle raw card details.
- Money: `numeric(12,2)` in the DB; `{ amount: "350.00", currency: "EGP" }` in the API;
  never JavaScript floating-point arithmetic for money.
- No external calls (payment provider, email) inside database transactions.
- Stock is changed only by the inventory service, under row locks, with a stock movement.
- Every new table needs Row Level Security enabled (Supabase lockdown, D-088).
- Secrets only in environment variables; never with a `NEXT_PUBLIC_` prefix; never logged.

## Definition of done (every task)

- Behavior matches the PRD acceptance criteria
- The task's test cases (T-*) pass, failure cases included
- `npm run lint`, `npm run typecheck`, tests and `npm run build` pass
- No new gaps in the essential security checklist
- New screens: loading, empty and error states; keyboard accessible; works at 360 px
- Shared Zod schemas updated for API changes
- `docs/progress.md` updated; decision log updated if a decision changed

## Git

One short-lived branch per task (`feat/...`, `fix/...`), Conventional Commits,
`main` always deployable, migrations in the same branch as the code that needs them.

## Commands

```bash
npm install
npm run dev          # storefront localhost:3000, dashboard admin.localhost:3000
npm run typecheck
npm run lint
npm test             # Vitest
npm run build
npm run db:test      # database rules; reset the local DB before rerunning
```

## Current status

Phase 4 (Repository and environments): task 1 (monorepo skeleton) **done** (13 Oct 2026);
task 2 (logical classes, next-intl in the dashboard) **done** (14 Oct 2026);
task 3 (Prisma migrations and database tests on local Supabase) **done** (19 Oct 2026);
task 4 (Mailpit SMTP, `.env.example` files, README) **done** (19 Oct 2026);
task 5 (`/api/*` rewrites, `GET /api/v1/health`, D-149) **done** (20 Oct 2026).
task 6 (GitHub Actions CI, D-150) **done** (20 Oct 2026);
task 7 (Supabase demo project, private Vercel projects in `arn1`, D-151 to D-154) **done** (22 Oct 2026).
Phase 4 is done. Phase 5 (Backend foundation) task 0 **done** (3 Dec 2026): **D-155 merged the
three apps into one Next.js app at the repository root with two addresses**, address guard in
`src/proxy.ts` (T-AZ-05); Next 16.4.6 and an `effect` override for security advisories (PR #11).
Demo: one Vercel project, `beauty-store-eg.vercel.app` (storefront) and
`beauty-store-eg-admin.vercel.app` (dashboard). Task 1 (route-handler wrapper) **done** (6 Dec 2026, PR #14);
task 2 (typed service errors, D-157) **done** (6 Dec 2026, PR #15);
task 3 (transaction helper, ESLint layering rules) **done** (6 Dec 2026, PR #16);
task 4 (Pino logging, Sentry, environment check at startup) **done** (6 Dec 2026, PR #17);
task 5 (rate limiter, idempotency keys, pagination, clock) next.
See `docs/progress.md`; setup and deployment steps are in `README.md`.

Database (task 3): schema, migrations and `test-constraints.mjs` live in `prisma/`.
Local database is the Supabase CLI stack (Docker Desktop must be running; `npx supabase start`,
DB on port 54322, Studio 54323, Mailpit 54324). Prisma 7 notes: `.env` is loaded by
`import "dotenv/config"` in `prisma.config.ts`; run `npx prisma generate` yourself (the client in
`src/generated/` is gitignored); extensions are created in SQL, not via Prisma (D-148).
`npm run db:test` inserts rows, so reset the local DB before rerunning.
Prisma refuses `migrate reset` from Claude without the user's explicit consent each time.

Dashboard language: cookie `dashboard_locale` until phase 10 (D-147); fonts per D-146.
The layering rules live in the one root `eslint.config.mjs` (task 5.3; D-144's shared config package is
superseded): `src/app` and `src/proxy.ts` never import `@/platform/db`, `@/generated/*`, Prisma, `pg`
or repositories; `src/shared` imports nothing from the rest of `src/`; a module never imports another
module's repository. Repositories call `getDb()`; services wrap work in `transaction()` (D-155).
