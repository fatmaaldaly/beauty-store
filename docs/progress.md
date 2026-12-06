# Progress

Current phase: 5, Backend foundation (milestone M1)
Current task: 5.2 (typed service errors), in review as PR #15; next task 5.3 (Prisma client, transaction helper, ESLint import rule)

## Phase 5

| Task | Description | Status | Branch | Tests |
| --- | --- | --- | --- | --- |
| 5.0 | One app, two addresses (D-155): code moved to the repository root, workspaces and Turborepo removed, address guard in `src/proxy.ts`, one Vercel project | Done, 3 Dec 2026 | `refactor/single-app` (PR #12), security fix `fix/next-security` (PR #11) | CI green on PR #12; deployed: both addresses ask for Vercel login when signed out; signed in, health 200 `{"status":"ok","database":"ok"}`, dashboard address redirects `/` to `/admin`, `/admin` on the storefront address answers `Not found`. Local: T-AZ-05 unit tests 33/33; lint, typecheck, format:check, build; manual with `next start`: storefront address 200 on `/`, 404 on `/admin`, `/%61dmin` and `/api/v1/admin/*` (D-123 JSON); dashboard address `/` → 307 `/admin`, `/admin` 200, `/next.svg` 404; `127.0.0.1` 404; `dashboard_locale=ar` gives `lang="ar" dir="rtl"`; `db:test` ran in CI on PR #12 |
| 5.1 | Route-handler wrapper: request ID, Origin and JSON check, session and permission hooks, Zod validation, error mapping (D-121 to D-123, D-156) | Done, 6 Dec 2026 (PR #14): steps A (error catalog, `AppError`, `errorResponse`), B (`route()`, request IDs, data envelope), C (Origin and JSON check) and F (health on the wrapper) done 3 Dec 2026; D (Zod validation) and E (session and permission hooks) done 6 Dec 2026 | `feat/route-wrapper` (PR #14) | CI green on PR #14;  146 unit tests: step E (21: 401 `UNAUTHENTICATED` without a session, 403 `FORBIDDEN` without the permission (TH-04), handler never runs; store routes never read the staff session and admin routes never the customer session (D-073); Origin check before any session lookup; 401 and 403 before 400 and 422; a failing session lookup is 500, not a way in; stubs find no session; declared access readable for T-AZ-01; type tests: `ctx.customer` and `ctx.staff` only where declared, a route without access or with an unknown permission doesn't compile); step D (17: valid body, params and query reach the handler typed; broken and empty JSON 400 `MALFORMED_REQUEST`; every invalid field in `details` with nested paths; unknown field such as `price` 422 (R-002); custom detail code; Origin check still answers first; `__proto__` in the query; type tests checked by `tsc`); T-SY-03 (no leak, request ID), T-AU-11 (51 cases: foreign, missing, `null` and look-alike Origins; store Origin on admin routes; form, text and missing Content-Type; all four mutation methods; handler never runs), request ID on every response; lint, typecheck, format:check, build; manual with `next start`: health 503 and the guard's 404 carry `X-Request-Id` and the same `requestId` |
| 5.2 | Typed service errors and the error code catalog in `src/shared` (D-123, D-157) | In review (PR #15): catalog done in 5.1; typed errors, per-code `details` (D-157), `Retry-After`, 5xx logging done 6 Dec 2026 | `feat/service-errors` (PR #15) | CI green on PR #15; 195 unit tests: every typed error gives its catalog status, code, name and default message; its body parses with the shared `ErrorResponse`; every business code in the catalog has a typed error (except `PRICE_CHANGED`, phase 8); `OUT_OF_STOCK`, `REFUND_EXCEEDS_PAID` and `PRODUCT_NOT_ACTIVATABLE` details; empty list left out; `Retry-After` rounded up, at least 1; a 5xx cause is logged, never sent; 4xx not logged; the schema refuses details in the wrong shape and unknown codes; type tests: a code can't carry another code's details; lint, typecheck, format:check, build |

Task 5.0 done (3 Dec 2026): `main` deploys automatically to the one private Vercel project.

### Demo deployment (since 5.0)

| Project | Domains | Root Directory |
| --- | --- | --- |
| `beauty-store` (team "fatimaaldaly05-1935's projects") | `beauty-store-eg.vercel.app` (storefront, `STOREFRONT_URL`), `beauty-store-eg-admin.vercel.app` (dashboard, `DASHBOARD_URL`) | repository root |

Node.js 22.x, region `arn1` (`vercel.json`, D-153, D-154), Ignored Build Step "Only build production", Deployment Protection "All Deployments" (D-151), environment variables scoped to Production only: `DATABASE_URL` (transaction pooler, 6543), `DIRECT_URL` (session pooler, 5432), `STOREFRONT_URL`, `DASHBOARD_URL`, `NEXT_PUBLIC_SITE_URL`. Same Supabase project `beauty-store-demo`. The three phase 4 projects below are deleted once the new one is checked.

## Phase 4

| Task | Description | Status | Branch | Tests |
| --- | --- | --- | --- | --- |
| 4.1 | Monorepo skeleton: npm workspaces, Turborepo, three Next.js apps, `packages/shared`, Prettier | Done, 13 Oct 2026 | `main` (no branch, by choice) | lint, typecheck, build pass |
| 4.2 | Tailwind logical classes; next-intl in the dashboard | Done, 14 Oct 2026 | `feat/rtl-and-i18n` | lint, typecheck, build; manual: switch, RTL, keyboard, 360 px, cookie tampering |
| 4.3 | Prisma schema, constraints migration, database test script on local Supabase | Done, 19 Oct 2026 | `feat/database-setup` | lint, typecheck, build; `db:test` 22/22 incl. T-SY-05; manual: public API key gets "permission denied" (TH-12) |
| 4.4 | Mailpit, `.env.example` files, README | Done, 19 Oct 2026 | `feat/env-and-readme` | NFR-28: fresh-clone walkthrough in 10 min; manual: SMTP test email reached Mailpit |
| 4.5 | `/api/*` rewrites and `GET /api/v1/health` | Done, 20 Oct 2026 | `feat/api-proxy-and-health` | lint, typecheck, build; manual: health 200 on :3002 and through both proxies (:3000, :3001); database stopped gives 503 `SERVICE_UNAVAILABLE` through the proxies; recovers without restart; missing `API_INTERNAL_URL` stops the frontend from starting |
| 4.6 | GitHub Actions CI | Done, 20 Oct 2026 | `feat/ci` | CI green on PR #5: format, lint, typecheck, migrations on empty `postgres:17`, `db:test` incl. T-SY-05, build, dependency scan and Gitleaks (T-NF-07) |
| 4.7 | Supabase demo project and private Vercel projects | Done, 22 Oct 2026 | `feat/deploy-demo` (PRs #7, #8), `chore/frontend-regions` (PR #9) | `db:test` 22/22 on the demo database incl. T-SY-05; lint, typecheck, build, format:check; manual, deployed: all three apps ask for Vercel login when signed out; API health 200 when signed in; health 200 through both frontends' proxies (bypass header accepted); functions in `arn1` on Node.js 22.x; neither `x-middleware-rewrite` nor `x-vercel-protection-bypass` in the response |

Phase 4 done (22 Oct 2026): `main` deploys automatically to the three private Vercel projects.

### Demo deployment (phase 4, replaced by 5.0)

| Project | Domain | Root Directory |
| --- | --- | --- |
| `beauty-store-api` | `beauty-store-demo-api.vercel.app` | `apps/api` |
| `beauty-store-demo-storefront` | `beauty-store-demo-storefront.vercel.app` | `apps/storefront` |
| `beauty-store-demo-dashboard` | `beauty-store-demo-dashboard.vercel.app` | `apps/dashboard` |

All three: Node.js 22.x, region `arn1` (D-153, D-154), Ignored Build Step "Only build production", Deployment Protection "All Deployments" (D-151), environment variables scoped to Production only. Supabase project `beauty-store-demo` (Stockholm, Data API off), migrations applied by hand (D-152).

## Known gaps

- Security fix (3 Dec 2026, branch `fix/next-security`): Next.js 16.0.0 to 16.4.4 had critical advisories (remote code execution in image optimization and `use cache`, among others); `next` and `eslint-config-next` moved from 16.4.0 to 16.4.6. Prisma 7.10.1 (the newest 7.x) pins `effect` 3.20.0, which has a high ReDoS advisory (fixed in 3.22.1), so the root `package.json` has `"overrides": { "effect": "3.22.6" }`. Remove the override once a Prisma release ships a fixed `effect`. npm only applied the override to a freshly built lockfile, so `package-lock.json` was rebuilt (196 patch and minor updates within the existing ranges). `npm ls` labels the overridden `effect` "invalid"; that's an npm display quirk, and `npm ci` and `npm audit` accept it. Both audits (production and full) now report 0 vulnerabilities; the old `braces` issue via `eslint-config-next` is gone with the rebuilt lockfile.
- Build warning on Vercel: `npm warn deprecated eslint@9.39.5` (ESLint 9 is out of support). Lint tooling only, not deployed. Upgrade to ESLint 10 once `eslint-config-next` supports it, together with the shared ESLint config (D-144, phase 5).

## Notes

- 4.1: the create-next-app `--api` template has no ESLint config or `lint` script; both were added by hand.
- 4.1: create-next-app reports "not writable" when the parent folder doesn't exist yet.
- 4.1: `.gitattributes` forces LF line endings so Prettier and the Linux CI match Windows checkouts.
- 4.2: candidate ESLint rule for phase 5 (D-144): reject physical direction classes (`pl-`, `mr-`, `text-left`, `left-`, `border-l`, ...).
- 4.2: test for phase 5: `ar.json` has exactly the same keys as `en.json` (TypeScript only checks code against `en.json`).
- 4.2: phase 6: move the locale list (`en`, `ar`) to `packages/shared`, shared with `staff_users.locale` in the API.
- 4.2: all dashboard messages are sent to the browser through `NextIntlClientProvider`; limit per screen in phase 10 if the files grow.
- 4.2: `.vscode/settings.json` sets LF line endings and format-on-save with Prettier.
- 4.3: the verified database files moved from `docs/database/` to `apps/api/` (`prisma.config.ts`, `prisma/schema.prisma`, `prisma/sql/`, `prisma/test-constraints.mjs`).
- 4.3: D-148: `pg_trgm` and `citext` are created in the init migration; Prisma's `postgresqlExtensions` preview reported Supabase's pre-installed extensions as drift.
- 4.3: Prisma 7 doesn't load `.env`; `prisma.config.ts` starts with `import "dotenv/config"` (dev dependency). CI and Vercel set real environment variables instead.
- 4.3: Prisma 7 `migrate dev` no longer generates the client; run `npx prisma generate`. The client (`apps/api/src/generated/`) is gitignored, so CI (4.6) must generate it before typecheck.
- 4.3: `npm run db:test -w @beauty/api` inserts rows; run `npx prisma migrate reset` (local only) before running it again.
- 4.3: local Supabase needs Docker Desktop running before `npx supabase start`; first start downloads the images.
- 4.3: local Supabase includes Mailpit (http://127.0.0.1:54324); check in 4.4 whether a separate Mailpit is still needed.
- 4.4: no separate Mailpit: the one in the Supabase stack is used (D-085 unchanged). `supabase/config.toml` exposes its SMTP port 54325; a test email sent there showed up in the inbox.
- 4.4: phase 5 decides whether the local SMTP host and port become environment variables (architecture section 7 lists none) or defaults in the local email sender.
- 4.4: `.env.example` values: only local, non-secret values filled in; every key is blank, even local Supabase keys, so the CI secret scan (4.6) has nothing to flag.
- 4.4: NFR-28 walkthrough: fresh clone to `npm run dev` in 10 minutes by following the README alone (Docker images were already downloaded; a new machine adds about 10 minutes).
- 4.4: `npm run format:check` fails on `apps/api/prisma/test-constraints.mjs` (sandbox file, never formatted); fix before CI runs format checks in 4.6.
- 4.4: add the health check to the README in 4.5 (done: "Check it's running").
- 4.5: D-149: the health check returns 503 `SERVICE_UNAVAILABLE` when the database is unreachable or slower than 2 seconds. A refused connection fails at once, so the timeout only applies to a slow database.
- 4.5: `API_INTERNAL_URL` is read when `next.config.ts` loads, so on Vercel (4.7) it must be set before the build, and changing it needs a redeploy. The config throws if it's missing; there is no localhost fallback.
- 4.5: when the API app itself is down, the frontends' proxy answers with a plain-text `500 Internal Server Error`, not the D-123 JSON. The frontends' API client (phases 7 and 10) must treat any non-JSON error response as a generic failure.
- 4.5: the frontends must never get their own `app/api` folder; the rewrite (afterFiles) would be shadowed by it.
- 4.5: Windows can reserve the Supabase ports (WinNAT, 54318-54417 on 20 Oct); fix in the README troubleshooting table.
- 4.6: Turborepo 2 strict env mode: a task only sees variables listed in `turbo.json`. Locally `.env` files hide this, because Next reads them from disk. Any new variable a build or `next.config.ts` needs must be added there (`env` if it changes the output, `passThroughEnv` if not).
- 4.6: `next typegen` loads `next.config.ts`, so typecheck needs `API_INTERNAL_URL` too.
- 4.6: the API build needs `DATABASE_URL` to be set (Next imports `db.ts` while collecting routes; no connection is made). Vercel (4.7) needs it at build time.
- 4.6: the "Dependency scan (all, report only)" step shows red with an annotation while the `braces` issue exists; that's expected (D-150) and doesn't fail the job.
- 4.6: phase 5 adds Vitest and the seed-twice check (BE-16) to CI.
- 4.6: GitHub notice: `ubuntu-latest` moves to Ubuntu 26 from 19 Oct 2026; watch the first runs after the switch.
- 4.6: GitHub settings (not in code): ruleset "CI" on the default branch, active, no bypass: no deletion, no force push, pull request required (0 approvals, so a solo developer can merge), required status check `ci` (the job name in `ci.yml`; rename both together). Secret Protection push protection is on (NFR-16). From now on every change to `main` goes through a PR.
- 4.7: Supabase project `beauty-store-demo` created with the "Europe" option, which assigned Stockholm (`eu-north-1`); API functions in `arn1` (D-153). Data API turned off at creation (D-088); "automatic RLS" left off, because the migrations enable RLS and the demo must match local and CI.
- 4.7: migrations applied by hand (D-152); `db:test` 22/22 on the demo database incl. T-SY-05 and SM-3 (`bought=5 soldOut=15 finalStock=0`), then `migrate reset` to leave it empty.
- 4.7: the session pooler (port 5432) allows 15 clients on the Nano compute, so the 20-client concurrency tests fail there with `EMAXCONNSESSION`. Run `db:test` against Supabase with `DB_URL` set to the transaction pooler (port 6543), which queues extra clients instead. Phase 5: keep the app's `pg` pool small per function.
- 4.7: Free-plan direct connections are IPv6-only; Vercel and GitHub Actions use IPv4, so `DIRECT_URL` is the session pooler string and `DATABASE_URL` the transaction pooler.
- 4.7: D-151: `/api/*` forwarding moved from `rewrites()` to `src/proxy.ts` in both frontends, adding `x-vercel-protection-bypass` from `API_PROTECTION_BYPASS` (read at runtime). Verified with `next start` against a fake API: path, query and secret forwarded; the secret is not in the response.
- 4.7: a proxy rewrite to another host makes Next add `x-middleware-rewrite: <API_INTERNAL_URL>/...` to the response, which reveals the API address. Vercel strips it (checked 22 Oct 2026, see below).
- 4.7: Next 16 refuses a second `next dev` in the same app folder ("Another next dev server is already running"); use `next build` + `next start -p <port>` for a second instance.
- 4.7: Prisma 7's `env("DIRECT_URL")` makes even `prisma generate` fail without the variable, so the API build (`prisma generate && next build`) needs `DIRECT_URL` (Turborepo `passThroughEnv`, and set in Vercel).
- 4.7: renaming a Vercel project doesn't rename its domain. The API was imported as `beauty-store` and got `beauty-store-omega.vercel.app`; `beauty-store-demo-api.vercel.app` was added and the old domain removed.
- 4.7: `beauty-store-api.vercel.app` belongs to another Vercel team (it answered with Vercel's 404). The frontends send the bypass secret to `API_INTERNAL_URL`, so only ever set it to a domain you have opened yourself and seen your own login page or health JSON on.
- 4.7: Vercel defaults to the newest Node.js (24.x); all three projects are set to 22.x to match CI (`ci.yml`). Change both together.
- 4.7: a project only gets a deployment after the first build; if the import screen is left before deploying, use Deployments → ⋯ → Create Deployment → `main`. Environment variables reach only builds started after they are saved.
- 4.7: `NEXT_PUBLIC_SITE_URL` is copied into the browser code at build time; if the storefront domain changes, update it and redeploy.
- 4.7: on Vercel the response has no `x-middleware-rewrite` header, so the API address stays private (D-072); the bypass header is not echoed either.
- 4.7: `apps/api/app/route.ts` is the `--api` template's "Hello world" route at `/`; remove it in phase 5.
- 5.0: D-155 makes the phase 4 notes about `API_INTERNAL_URL`, `API_PROTECTION_BYPASS`, the `/api/*` forwarding proxy, `x-middleware-rewrite`, Turborepo's strict env mode and `-w @beauty/api` historical; they apply only up to the merge into one app.
- 5.0: the address guard fails closed: any address other than `STOREFRONT_URL` and `DASHBOARD_URL` gets 404, including Vercel's per-deployment URLs. Check in phase 9 which address Vercel Cron and the Paymob webhook call, and that it is the storefront address.
- 5.0: locally the dashboard is `http://admin.localhost:3000`; Chrome, Edge and Firefox send `*.localhost` to your own machine. Over plain HTTP the cookies drop the `__Host-` prefix (api-contracts section 4), but each still stays on its own address.
- 5.0: the "Hello world" route (`apps/api/app/route.ts`) is deleted in the move; it would clash with the storefront's `/`.
- 5.0: the guard's rules are a pure function in `src/platform/address-guard.ts` with Vitest tests next to it; `src/proxy.ts` only applies the result. Paths are decoded, lowercased and have repeated slashes collapsed before the check, so `/%61dmin`, `/ADMIN` and `//admin` are refused on the storefront address.
- 5.0: the proxy matcher skips `_next/static`, `_next/image` and `favicon.ico` (public build assets); `public/` files go through the guard, so storefront images are not served on the dashboard address.
- 5.0: Vitest added now for T-AZ-05 (`npm test`, also in CI); `@types/node` raised from 20 to 22 because Vitest 5 needs it, matching Node 22.
- 5.0: the old per-app `.env` files were copied to `.env.backup.api`, `.env.backup.storefront` and `.env.backup.dashboard` at the root (ignored by Git) and merged into one `.env`; delete the backups once the app runs.
- 5.0: the Next.js and `effect` advisories found on 2 Dec 2026 were fixed on `main` by `fix/next-security` (PR #11, see Known gaps) and merged into this branch on 3 Dec 2026: Next 16.4.6 and the `effect` override moved to the single root `package.json`, and the lockfile was rebuilt. Both audits report 0 vulnerabilities.
- 5.0: `beauty-store.vercel.app`, `beauty-store-admin.vercel.app` and `beauty-store-demo.vercel.app` belong to other Vercel accounts (public sites, checked 3 Dec 2026). Before choosing a `.vercel.app` name, open it signed out: a free name answers `404 DEPLOYMENT_NOT_FOUND`; our own sites show the Vercel login page.
- 5.0: the first deploy's `DATABASE_URL` and `DIRECT_URL` held the local values (`127.0.0.1:54322`), so health answered 503 and the runtime log said `Can't reach database server at 127.0.0.1:54322`. Never import the local `.env` into Vercel; take the demo strings from Supabase → Connect. Sensitive Vercel variables can't be read back, so they can't be copied from another project either.
- 5.0: health failures are explained in the runtime logs (project → Logs, line `Database ping failed:`), not in the build log.
- 5.0: Vercel's per-deployment address (`beauty-store-<hash>-….vercel.app`) answers `Not found`, so the deploy screen's preview shows "Not found". That is the address guard working, not an error.
- 5.1: D-156 (3 Dec 2026) settles which requests get the Origin and JSON check: POST, PUT, PATCH and DELETE (any method except GET, HEAD and OPTIONS) in the `store` and `admin` groups; a wrong `Content-Type` is `ORIGIN_NOT_ALLOWED`, and `MALFORMED_REQUEST` is only for unparseable JSON. `integrations` and `health` routes aren't Origin-checked: webhooks and the daily job must verify a signature or secret instead (phase 9).
- 5.1: files: error catalog `src/shared/errors.ts` (`ERROR_CODES`, 26 codes with status and default message; `ErrorResponse` now has `details` and a required `requestId`); `src/platform/errors.ts` (`AppError`, `errorResponse`); `src/platform/request-id.ts`; `src/platform/route.ts` (`route()`); `src/platform/origin-check.ts`. Tests sit next to each file (`*.test.ts`).
- 5.1: a route returns plain data (sent as `{ "data": ... }`, status 200, `Cache-Control: no-store`) or a ready `Response` for its own shape (health check, later webhooks). Endpoints that may be cached return their own `Response`.
- 5.1: unexpected errors are logged with `console.error("[req_...] Unexpected error:", error)` until task 4 of this phase adds Pino and Sentry; the client only sees `INTERNAL_ERROR` and the request ID.
- 5.1: `errorResponse` sets `X-Request-Id` itself, so errors from the address guard (`proxy.ts`) carry it too, not only those from `route()`.
- 5.1: a `Response` from `Response.redirect()` or `fetch()` has read-only headers; `route()` copies a returned `Response` before adding `X-Request-Id` (a test caught the `TypeError: immutable`).
- 5.1: `vitest.config.ts` maps `@/` to `src/` like `tsconfig.json`, so tests import the same way as the app.
- 5.1: step D: `route({ body, query, params, handler })` takes optional Zod schemas; the handler gets `ctx.body`, `ctx.query` and `ctx.params` typed from them (`undefined` without a schema; raw params without a params schema). Helpers in `src/platform/validation.ts`. Order: params, query, then body; the first invalid part is reported. Validation runs after the Origin check and will run after step E's session and permission checks, so a caller who isn't allowed in gets 401 or 403, never a 422 that reveals the schema.
- 5.1: request schemas must use `z.strictObject(...)`: `z.object(...)` silently drops unknown fields, but BE-04 says reject them. The wrapper can't enforce this; candidate for a lint rule or a review checklist item.
- 5.1: detail codes are the Zod issue code in capitals (`TOO_SMALL`, `INVALID_FORMAT`, `UNRECOGNIZED_KEYS`, ...); a custom check gives its own with `.refine(check, { message, params: { code: "INVALID_PHONE" } })`. Unknown fields are one detail at path `""` (the object), with the key names in its message.
- 5.1: query values are strings (schemas use `z.coerce.number()`); a repeated key becomes an array. The query object is built with a Map and `Object.fromEntries`, so `?__proto__=x` is a plain field (rejected as unknown) and can't change the object's prototype.
- 5.1: open question for phase 7: api-contracts section 3 (ST-05) says invalid storefront filters are ignored, but BE-04 says unknown fields are rejected. Decide whether storefront list endpoints ignore unknown query parameters (for example `utm_source`) and record it in the decision log.
- 5.1: step E: every route declares who may call it, or it doesn't compile: store routes `access: "public" | "customer" | "customer-if-signed-in"` (the last for place order, which links a signed-in customer but doesn't need one); admin routes `permission:` one of the 16 names in `src/shared/permissions.ts`, or `"any-staff"` (own password, navigation counters); `integrations` and `health` routes declare nothing. The handler gets `ctx.customer` or `ctx.staff` only when its route declared them. `RouteOptions` is a union with one member per access level, because TypeScript didn't infer the access from a generic `A & {...}`.
- 5.1: the session lookups `getCustomerSession` and `getStaffSession` (`src/platform/session.ts`) are stubs that return `null` until phase 6 (tasks 1 and 3), so every customer and admin route answers 401 until then (closed, not open). The staff session carries `permissions` already resolved from the role, so phase 6 task 4's permission map (D-041) plugs in there and the wrapper only checks membership. Phase 6 also decides how a renewed session cookie (D-075, AD-01 idle timeout) gets onto the response.
- 5.1: guest-token access (the emailed order link) is not an access level: those routes are `"public"` and the service checks the hashed token, answering 404 (T-AZ-03).
- 5.1: `route()` returns the handler with an `access` property (`{ group, access }` or `{ group, permission }`), so the generated T-AZ-01 suite (phase 6) can list every admin route's permission. Next.js accepts the extra property on the exported `GET`/`POST`.
- 5.1: tests replace the session module with `vi.mock("./session", ...)`; `origin-check.test.ts` mocks a signed-in Admin so admin routes still reach the handler.
- 5.2: D-157 (6 Dec 2026): `details` has a shape per error code, defined once in `ERROR_DETAILS` (`src/shared/errors.ts`). `ErrorResponse` is a Zod union with one member per code that has details plus one for all other codes, so a frontend narrows on `code` and gets typed details. A new entry in `ERROR_DETAILS` needs a member in that union too; the contract test catches a missing one.
- 5.2: `ErrorDetail` was renamed `FieldError` (the `{ path, code, message }` shape), because it's no longer the only kind of detail. New `Money` schema in `src/shared/money.ts` (`{ amount: "350.00", currency: "EGP" }`, up to 10 digits before the point like `numeric(12,2)`, not negative for now).
- 5.2: `AppError<C>` is generic over its code: `details` must match the code (`never` for codes without details) and `retryAfterSeconds` is allowed only on `RATE_LIMITED`. `errorResponse` sends it as `Retry-After`, rounded up and at least 1.
- 5.2: typed errors in `src/platform/service-errors.ts`, one class per business code (`OutOfStockError(items)`, `RefundExceedsPaidError(refundable)`, `RateLimitedError(seconds)`, `PaymentProviderError(cause)`, ...). Request-level codes (`UNAUTHENTICATED`, `FORBIDDEN`, `ORIGIN_NOT_ALLOWED`, `MALFORMED_REQUEST`, `VALIDATION_FAILED`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`) stay plain `AppError`s raised by the platform. `PriceChangedError` comes with the checkout quote in phase 8; a test lists the business codes and fails if one has no typed error.
- 5.2: 5xx `AppError`s (`PAYMENT_PROVIDER_ERROR`, `SERVICE_UNAVAILABLE`) are now logged with their `cause` and the request ID; before, only unexpected errors were logged, so a payment provider failure would have left no trace. 4xx errors are not logged. The health check's 503 now logs twice (`Database ping failed:` from `db.ts` and `[req_...] SERVICE_UNAVAILABLE:`); task 4 (Pino) can drop the first.
- 5.1: local Node is installed at `D:\Desktop\nodejs`, but the system PATH lists `C:\Desktop\nodejs`; shells that don't add the D: path can't find `node` or `npm`.
