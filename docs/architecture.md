# Architecture — Beauty & Cosmetics E-commerce Platform

Oct 8, 2026 · @Fatma

## 1. Summary

The platform is one Next.js app in TypeScript (D-155): a customer storefront, an admin dashboard and an API under `/api/v1`, with all business logic in server-side modules. The storefront and the dashboard are served on two different addresses from the same deployment, so their sessions stay separate. Only the server-side modules touch the database, the file storage and the external services. It runs as a modular monolith on Vercel, with PostgreSQL and image storage on Supabase, Paymob for card payments, Resend for email and Sentry for error tracking, all on free plans (D-065 to D-088 in the PRD).

This document describes how the parts fit together. It was approved on 8 October 2026, including the tooling choices in section 9, and updated on 2 December 2026 for the move from three apps to one (D-155). The database schema and the API endpoint contracts are designed in phase 3.

### Architecture principles

1. **One owner of data and rules.** Only repositories read or write the database, and only services call repositories. Pages and route handlers go through services; browsers never connect to Supabase directly (D-088, D-155).
2. **The server decides.** Prices, totals, stock, permissions and payment status are always computed or verified on the server (R-001 to R-003).
3. **Thin edges, plain core.** Route handlers only translate HTTP. Business logic lives in framework-independent services that can be tested without Next.js (D-071).
4. **Every external service sits behind an interface.** Payments, email, file storage and error reporting each have a small interface with one adapter per provider, so a client can switch providers by writing one adapter (D-077, D-085, D-086).
5. **One contract, written once.** Shared Zod schemas define every request and response; route handlers validate with them, pages and forms use their types, and the OpenAPI documentation is generated from them (D-069).
6. **Free now, paid later by configuration.** Nothing in the code depends on a free-tier workaround except settings, such as the order-expiry schedule (D-084).

## 2. System overview

Shoppers' browsers reach only the storefront address and staff browsers only the dashboard address; the server-side services are the single gateway to data and external services. The diagram below predates D-155: its three apps are now one app served on two addresses.

&#91;embedded content: system overview · 3 apps, 1 API, 5 external services\]

The one exception is payment: the shopper's browser is redirected to Paymob's hosted page, so card details never pass through our app (D-079). The app also reports errors to Sentry.

## 3. Components and responsibilities

Each component has one job. Anything not listed for a component is not its responsibility, which keeps bugs and security checks in one place.

| Component | Responsible for | Not responsible for | Talks to |
| --- | --- | --- | --- |
| Address guard (`src/proxy.ts`) | Sending each request to the right part of the app by address: dashboard pages and `/api/v1/admin/*` only on the dashboard address, everything else only on the storefront address; 404 for anything else and for unknown addresses (D-155) | Sessions, permissions (they're checked again in the handlers and pages) | Nothing; runs before every request |
| Storefront pages (`src/app/(store)`) | Customer pages rendered on the server for SEO and speed, reading through services; cart UI; checkout form; redirect to the payment page | Prices, stock checks, payment status, permissions | Services (reads); `/api/v1/store/*` (changes) |
| Dashboard pages (`src/app/(admin)/admin`) | Staff screens in English and Arabic (RTL); forms and tables; checking the staff session and permission before reading through a service; hiding actions a role can't use (convenience only) | Calculating revenue or stock | Services (reads); `/api/v1/admin/*` (changes) |
| Route handlers (`src/app/api/v1`) | Authentication and sessions; permission checks; validation; translating HTTP to service calls; receiving webhooks; the scheduled job | Business rules, rendering pages | Services |
| Modules (`src/modules`) and platform (`src/platform`) | All business rules; database transactions; calling external services through adapters | Reading HTTP requests or cookies | Database, storage, Paymob, Resend, Sentry |
| Shared schemas (`src/shared`) | Zod schemas for every request and response; shared types; constants such as order statuses, permission names and governorate codes | Any runtime logic that needs a server or database | Imported by pages, route handlers and services |
| Supabase PostgreSQL | Durable data with foreign keys, unique constraints and row locks | Business rules (they live in the services) | Repositories only (D-088) |
| Supabase Storage | Product and banner images in fixed WebP sizes; public read access | Deciding who may upload | The app writes; browsers read public image URLs |
| Paymob | Hosted card (and later wallet) payment page; signed webhooks; refunds; status lookups | Order logic | The app through the `PaymentProvider` adapter; shoppers' browsers on its hosted page |
| Resend | Delivering transactional emails | Deciding when to send | The app through the `EmailSender` adapter |
| Sentry | Collecting unhandled errors from the app | Business logging | The app |
| Vercel Cron | Calling the protected daily job endpoint | Running the job logic | The app |

## 4. Code structure

One repository holds one Next.js app (D-155). Business code is grouped by module, and each module has the same three layers.

### Repository layout

```
beauty-store/
├── src/
│   ├── app/
│   │   ├── (store)/              storefront pages, own root layout (English, LTR)
│   │   ├── (admin)/admin/        dashboard pages, own root layout (English/Arabic, RTL)
│   │   └── api/v1/...            thin route handlers (HTTP in, HTTP out)
│   ├── proxy.ts                  address guard: which address serves which paths
│   ├── modules/                  business modules (below)
│   ├── platform/                 db client, auth, errors, logging, adapters
│   ├── shared/                   Zod schemas, types, constants
│   ├── i18n/  components/        dashboard translations setup, UI components
│   └── generated/                Prisma client (not committed)
├── prisma/                       schema.prisma, migrations, seed
├── messages/                     dashboard translations (en.json, ar.json)
├── supabase/                     local Supabase CLI configuration
└── docs/                         architecture notes, OpenAPI output, runbooks
```

The two route groups have separate root layouts, so moving between the storefront and the dashboard is a full page load and dashboard code never reaches the storefront's JavaScript.

### API modules

| Module | Owns |
| --- | --- |
| `auth` | Customer and staff sign-in, sessions, password reset, email verification, invites, 2FA |
| `customers` | Profiles, addresses, account deletion and anonymization |
| `staff` | Staff accounts, roles, permission mapping |
| `catalog` | Products, options, variants, brands, categories, images, search |
| `inventory` | Stock levels, adjustments, stock movements, low-stock queries |
| `cart` | Server carts, guest cart merge, re-pricing |
| `orders` | Order placement transaction, snapshots, status lifecycle, cancellation, expiry, returns |
| `payments` | Payment sessions, webhooks, reconciliation, refunds, COD collection |
| `shipping` | Governorates, fees, free-shipping threshold |
| `content` | Homepage banners and featured products |
| `settings` | Store settings such as COD limit, return window, low-stock threshold |
| `analytics` | Dashboard metrics and CSV exports |
| `audit` | Writing and reading the audit log |
| `notifications` | Deciding which email to send and building it |
| `jobs` | The daily sweep and any future scheduled tasks |

### Layers inside each module

| Layer | File example | Does | Never does |
| --- | --- | --- | --- |
| Route handler | `src/app/api/v1/admin/orders/route.ts` | Reads the request, resolves the session, checks the permission, validates with Zod, calls a service, maps the result or error to HTTP | Business rules, database queries |
| Service | `modules/orders/order.service.ts` | Business rules and transactions, e.g. `placeOrder`, `cancelOrder` | Read HTTP requests or cookies |
| Repository | `modules/orders/order.repository.ts` | Prisma queries, including the raw `SELECT ... FOR UPDATE` row lock for stock | Decide business outcomes |

### Dependency rules

- Route handlers and server-rendered pages call services; services call repositories and adapters. Never the other way around.
- Pages and route handlers never import a repository, the database client or the generated Prisma client; an ESLint import rule enforces this (D-155).
- A dashboard page checks the staff session and the named permission with the same helper as the admin route handlers before it calls a service. A storefront page that shows a customer's own data resolves the customer session first and passes it to the service, which checks ownership (R-003).
- A module uses another module only through its service, never its repository. For example, `orders` asks `inventory.service` to reserve stock rather than writing stock rows itself.
- External services are reached only through interfaces in `src/platform/adapters`: `PaymentProvider`, `EmailSender`, `FileStorage`, `ErrorReporter`.
- `src/shared` imports nothing from the rest of `src/`, so it stays safe to use in browser code.

## 5. Key runtime flows

Three flows show how the parts cooperate. The full user journeys are in PRD section D.

### 5.1 An authenticated staff request

The staff browser only ever talks to the dashboard address, so the staff session cookie belongs to that address alone (D-072, D-155). Every check happens on the server.

```mermaid
sequenceDiagram
    participant B as Staff browser
    participant G as Address guard (proxy.ts)
    participant A as Admin route handler
    participant S as Orders service
    participant DB as PostgreSQL
    B->>G: POST /api/v1/admin/orders/1042/transitions (cookie, JSON)
    G->>G: Dashboard address and admin path? Otherwise 404
    G->>A: Continue
    A->>A: Check Origin header and JSON content type
    A->>DB: Look up session by hashed cookie value
    DB-->>A: Staff member, role, active
    A->>A: Role has permission orders.update?
    A->>A: Validate body with shared Zod schema
    A->>S: shipOrder(orderId, tracking, actor)
    S->>DB: Transaction: check status Processing, update, write history and audit log
    S-->>A: Updated order
    A-->>B: 200 with order JSON
```

If any check fails, the route handler returns the shared error format: 401 for no valid session, 403 for a missing permission, 404 for a record the user may not see, 409 for an invalid status change, and 422 for validation errors.

### 5.2 Checkout with a card payment

The orders module doesn't know which payment provider is in use; it only talks to the `PaymentProvider` interface (D-077).

```mermaid
sequenceDiagram
    participant SF as Storefront
    participant O as Orders service
    participant P as Payments service
    participant AD as Paymob adapter
    participant PM as Paymob
    SF->>O: placeOrder(items, address, CARD, idempotency key)
    O->>O: Transaction: release expired orders, lock and deduct stock, create order
    O->>P: startPayment(order)
    P->>AD: createSession(amount, order reference)
    AD->>PM: Create payment intention
    PM-->>AD: Hosted page URL
    AD-->>SF: Redirect URL (via P and O)
    PM->>P: Webhook (through AD.verifyWebhook)
    P->>P: Signature valid? Event new? Amount matches?
    P->>O: markPaid(order)
```

Swapping Paymob for Kashier means writing a new adapter with the same four methods (create session, verify webhook, refund, get status); nothing else changes.

### 5.3 On-demand order expiry

On free hosting, expired unpaid card orders are released at the moment they matter, plus once a day (D-084).

```mermaid
flowchart TD
    T1[Someone places an order] --> R[Release expired orders]
    T2[Staff open the order list] --> R
    T3[Customer opens an order] --> R
    T4[Daily Vercel Cron sweep] --> R
    R --> Q[Find card orders AwaitingPayment older than 30 min]
    Q --> C{Ask payment provider: paid?}
    C -- Paid --> P[Confirm order, record payment]
    C -- Not paid --> X[Cancel order, return stock, queue expiry email]
```

The release step locks each order row before changing it, so a webhook arriving at the same moment can't produce a double update. On paid hosting, a cron job every few minutes calls the same release function.

## 6. Cross-cutting concerns

These apply to every module and are built once, in the backend foundation phase, before any feature module.

| Concern | Approach | Decisions |
| --- | --- | --- |
| Sessions | Random session ID in an HttpOnly, Secure, SameSite=Lax cookie; only its hash stored in the database; new ID at every login; customer sessions 30 days renewed while active, staff per AD-01 | D-073, D-075 |
| Customer vs staff separation | Separate account tables and session types; the storefront and the dashboard on separate addresses, so each cookie lives only on its own address; admin routes read only the staff cookie, storefront routes only the customer cookie | D-042, D-072, D-155 |
| Authentication code | Own layer using vetted libraries for password hashing (Argon2id), Google OAuth and TOTP | D-074 |
| Authorization | Every admin route declares a named permission; roles map to permission lists in one file; customer routes check record ownership and return 404 for others' records | D-041, BE-03 |
| Forged requests (CSRF) | SameSite=Lax cookies, JSON-only mutations, Origin header check | D-076 |
| Validation | Shared Zod schemas validate every body, query and path parameter; unknown fields rejected | D-069, BE-04 |
| Errors | One error format (`code`, `message`, field `details`, `requestId`); service errors are typed (e.g. `OutOfStockError`) and mapped to HTTP status in one place | BE-01, BE-04 |
| Money | PostgreSQL `numeric(12,2)` in EGP; never JavaScript floating-point arithmetic for money; sent as strings with 2 decimals | BE-01, NFR-09 |
| Concurrency | Stock rows locked inside the order transaction; status changes check the current status in the same transaction; optimistic version numbers for admin edits | BE-05, AD-02 |
| Idempotency | Client-generated key on "place order"; webhook event IDs stored; idempotency keys on refunds | BE-06 |
| Rate limiting | Counters stored in PostgreSQL (shared across serverless instances) for sign-in, password reset and place-order | NFR-14 |
| Time | Stored in UTC; displayed and grouped in Africa/Cairo | D-045 |
| Dashboard languages | All interface text from translation files; `lang` and `dir` set from the staff member's saved language; logical CSS classes only | D-003, D-004, AD-15 |
| Logging | Structured JSON logs with a request ID; no passwords, tokens or full cookies in logs | BE-14 |
| Error tracking | Sentry in the app, with personal data scrubbed before sending | D-087 |
| Audit | Sensitive admin actions recorded by the service that performs them, inside the same transaction | D-044, BE-13 |
| Supabase lockdown | Public Data API off or restricted; Row Level Security on every table with no access rules; secret keys only in server-side code | D-088 |

## 7. Environments, configuration and deployment

There are two environments: your machine and one deployed demo (D-061). Code only reaches the demo after automated checks pass.

### Environments

|  | Local development | Deployed demo |
| --- | --- | --- |
| App | `npm run dev` from the repository root; storefront on `localhost:3000`, dashboard on `admin.localhost:3000` | One Vercel Hobby project with two addresses: the storefront's and the dashboard's (D-082, D-155) |
| Database | Supabase CLI local stack in Docker | Supabase Free project, Stockholm `eu-north-1` (D-083, D-153) |
| Images | Supabase CLI local storage | Supabase Storage bucket (D-086) |
| Payments | Paymob test keys; a tunnel tool forwards test webhooks to your machine | Paymob test keys (D-005) |
| Email | Mailpit catches every email locally | Resend; delivers only to your own address until a domain is verified (D-085) |
| Errors | Printed to the console | Sentry (D-087) |
| Data | Seed script: governorates, demo catalog, one Admin, one Staff | Same seed, run once |

### Configuration

All secrets come from environment variables; the repository contains only a `.env.example` file listing the names. Variables starting with `NEXT_PUBLIC_` reach the browser, so no secret ever uses that prefix.

| Kind | Variables (names only) |
| --- | --- |
| Server only | `DATABASE_URL` (pooled), `DIRECT_URL` (migrations), `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_HMAC_SECRET`, `PAYMOB_CARD_INTEGRATION_ID`, `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`, `SENTRY_DSN` |
| Addresses (server only) | `STOREFRONT_URL` and `DASHBOARD_URL`: used by the address guard, the Origin checks and links in emails (D-121, D-155) |
| Browser | `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_IMAGE_BASE_URL` |

The app checks all its variables at startup with a Zod schema and refuses to start if one is missing, so a misconfigured deployment fails immediately instead of at the first payment.

### Deployment pipeline

1. Every push and pull request runs CI (GitHub Actions): install, lint, type-check, unit and integration tests against a temporary PostgreSQL, and a production build of the app.
2. Merging to `main` runs database migrations against the demo database (`prisma migrate deploy` using `DIRECT_URL`), then Vercel deploys the app. Built in phase 5; until then migrations are applied by hand (D-152).
3. Migrations must be backward-compatible with the previous app version (add first, remove later), because the old code runs briefly against the new schema.
4. Rollback: redeploy the previous Vercel deployment; schema changes are rolled forward with a new migration, never by editing an applied one.
5. Branch preview deployments are turned off so nothing but `main` can write to the single demo database. (Previews would also be refused by the address guard, which only serves the two known addresses.)

### Scheduled job

Vercel Cron calls `/api/v1/jobs/daily` once a day, sending `CRON_SECRET` in the `Authorization` header; the endpoint rejects any other caller. On the free plan the call can arrive any time within the scheduled hour. The job is safe to run twice and safe to miss (BE-12).

## 8. Free-tier limits and risks

The free plans comfortably cover a portfolio demo. The table lists every limit that could affect it and what the design does about it.

| Risk | Limit | Impact | Mitigation |
| --- | --- | --- | --- |
| Database pauses | Supabase Free pauses after 7 days without activity | Demo offline until resumed in the Supabase dashboard | Daily cron touches the database; confirm after the first week; a monthly calendar check |
| No automatic backups | Daily backups are a Pro feature | Data loss if the demo database is damaged | Own backup and restore procedure, run once and documented (D-062); seed script can rebuild demo data |
| Image storage | 1 GB on Supabase Free | Uploads fail when full | Fixed WebP sizes; modest demo image count; storage usage shown in the runbook |
| Upload size | Vercel functions accept at most 4.5 MB per request | Large photos rejected | Browser-side resize; 4 MB limit (D-086) |
| Cron frequency | Vercel Hobby cron runs at most once a day | No minute-level jobs | On-demand order expiry (D-084) |
| Email reach | Resend without a verified domain only delivers to your own address | Testers don't receive emails | Explain on the demo's About page; emails visible in Resend's log |
| Commercial use | Vercel Hobby is personal and non-commercial only | Can't host a client store | Client projects move to a paid plan (section 10) |
| Cold starts | Serverless functions start slowly after idle time | First request after a pause is slower | Accepted for the demo (D-058); performance targets measured on paid-equivalent settings |
| Connection limits | Serverless functions open many short connections | Database connection errors under load | Pooled connection string for the app (D-083) |
| Function region | Functions far from the database add latency to every query | Slow API | Deploy the app's functions in the same European region as the database (D-153, D-154) |

## 9. Tooling choices (approved)

These smaller choices complete the architecture. Each is a widely used default for this stack; none changes the PRD. All were approved on 8 October 2026.

| ID | Area | Recommendation | Why |
| --- | --- | --- | --- |
| D-089 | Monorepo tooling | pnpm workspaces + Turborepo | pnpm links the shared package into all apps; Turborepo runs lint, test and build across apps and skips work that hasn't changed. Replaced: npm (D-143), then one app with no workspaces or Turborepo (D-155) |
| D-090 | Framework version | Latest stable Next.js and React at setup, TypeScript strict mode | One version across the codebase avoids subtle differences |
| D-091 | Styling and components | Tailwind CSS with logical (RTL-safe) classes; shadcn/ui components built on accessible Radix primitives | Components are copied into the project, so they're fully editable; accessibility comes built in |
| D-092 | Dashboard translations | next-intl, with the language taken from the staff member's saved preference | Designed for the Next.js App Router; handles messages, plurals, dates and numbers |
| D-093 | Dashboard data fetching and forms | TanStack Query for server data; React Hook Form with the shared Zod schemas | Caching, loading and error states handled consistently; the same validation rules as the API |
| D-094 | Storefront rendering | Server components with caching for catalog pages; client components only for cart and checkout interactions | Fast first load and good SEO (NFR-03, NFR-23) |
| D-095 | Image processing | sharp in the API to validate, resize and convert uploads to WebP | Standard, fast library for server-side image work |
| D-096 | Logging | Pino for structured JSON logs | Lightweight and fast; easy to add the request ID to every line |
| D-097 | Testing tools | Vitest for unit and integration tests; Playwright for end-to-end and accessibility checks (with axe) | Details come in the testing strategy; named now so the repository is set up for them |
| D-098 | CI | GitHub Actions running lint, type-check, tests and build on every push | Free for public repositories; blocks broken builds from reaching the demo |
| D-099 | Code quality | ESLint and Prettier; one config at the repository root (D-155) | Consistent style across the codebase |

## 10. Adapting the platform for a real client

Moving from the demo to a client's live store is mostly configuration and accounts, not code. The code changes are limited to branding and, if the client prefers other providers, new adapters.

| Area | Demo | Client store |
| --- | --- | --- |
| Hosting | Vercel Hobby (non-commercial) | Vercel Pro or another host that runs Next.js |
| Database and storage | Supabase Free | Supabase Pro: daily backups, no pausing; restore tested before launch |
| Payments | Paymob test keys | Client's own verified Paymob merchant account and live keys; one live test payment and refund |
| Domain and email | Platform addresses; Resend sends only to the developer | Client domain for the storefront and dashboard; domain verified in Resend |
| Scheduled jobs | Daily cron + on-demand expiry | Expiry job every few minutes |
| Search engines | Demo marked noindex (NFR-25) | Indexing allowed; sitemap submitted |
| Legal | Placeholder policy pages | Client's privacy, returns and terms reviewed by a lawyer; e-invoicing if the client is registered |
| Monitoring | Sentry free, one user | Plan sized to the client; uptime monitor and alerts |
| Branding | Demo store name, colors, logo | Client theme values and assets |

### Go-live checklist (summary)

- [ ] All environment variables set with live values; no test keys in production
- [ ] Database migrations applied; seed data replaced with the client's catalog
- [ ] First Admin created with the setup script; 2FA enabled
- [ ] One live card payment and refund completed successfully
- [ ] Backup restore tested on the production plan
- [ ] Security checklist and performance targets verified on production settings
