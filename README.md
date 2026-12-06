# Beauty Store

A B2C beauty and cosmetics store for Egypt (prices in EGP), built as a portfolio project.
It is one Next.js app served on two addresses (D-155): the shop on one, the staff dashboard on
the other, so customer and staff sessions never share an address.

| Part                                  | Folder                                  | Local address                     |
| ------------------------------------- | --------------------------------------- | --------------------------------- |
| Storefront (customer site)            | `src/app/(store)`                       | http://localhost:3000             |
| Dashboard (staff, English and Arabic) | `src/app/(admin)/admin`                 | http://admin.localhost:3000/admin |
| API (route handlers)                  | `src/app/api/v1`                        | both addresses, see below         |
| Business logic, database              | `src/modules`, `src/platform`, `prisma` |                                   |
| Zod schemas, types, constants         | `src/shared`                            |                                   |

`src/proxy.ts` decides which address serves which paths: the dashboard and `/api/v1/admin/*` only
on the dashboard address, everything else only on the storefront address, and 404 for any other
address (so `http://127.0.0.1:3000` doesn't work; use `localhost`).

Requirements, architecture and decisions are in [`docs/`](docs/); start with
[`docs/architecture.md`](docs/architecture.md) and [`docs/progress.md`](docs/progress.md).

## Prerequisites

- **Node.js 22 or newer** (`node -v`); npm comes with it
- **Git**
- **Docker Desktop**, running. The local database, file storage and email inbox run in Docker
  through the Supabase CLI, which is installed with the project's npm packages.
- A browser that sends `*.localhost` to your own machine: Chrome, Edge and Firefox do.

## First-time setup

Run every command from the repository root.

1. **Clone and install:**

   ```bash
   git clone https://github.com/fatmaaldaly/beauty-store.git
   cd beauty-store
   npm install
   ```

2. **Create your environment file** from the template. The local values are already filled in;
   blank values belong to features built in later phases and can stay empty for now.

   ```bash
   cp .env.example .env
   ```

   `.env` files are ignored by Git. Never commit one, and never give a secret a `NEXT_PUBLIC_` name
   (those values are sent to the browser).

3. **Start the local Supabase stack.** Open Docker Desktop first and wait until it says it is running.

   ```bash
   npx supabase start
   ```

   The first run downloads the Docker images and can take 10 minutes or more; later starts take
   seconds. It ends by printing the local addresses and keys.

4. **Create the database tables** and generate the Prisma client:

   ```bash
   npx prisma migrate deploy
   npx prisma generate
   ```

   `migrate deploy` only applies the migrations already in the repository; it never creates new ones
   or deletes data. The generated client (`src/generated/`) is not committed, so run
   `prisma generate` after every clone and every schema change.

5. **Check the database** (optional, about 10 seconds):

   ```bash
   npm run db:test
   ```

   It should end with `0 failed`. See [Database test data](#database-test-data) before running it again.

## Running the app

```bash
npm run dev
```

| Service                                     | Address                                                 |
| ------------------------------------------- | ------------------------------------------------------- |
| Storefront                                  | http://localhost:3000                                   |
| Dashboard                                   | http://admin.localhost:3000 (redirects to `/admin`)     |
| Supabase Studio (browse the database)       | http://127.0.0.1:54323                                  |
| Mailpit (every email the app sends locally) | http://127.0.0.1:54324                                  |
| PostgreSQL                                  | `127.0.0.1:54322`, user `postgres`, password `postgres` |

### Check it's running

The health check confirms the app can reach the database. It answers on both addresses:

```bash
curl http://localhost:3000/api/v1/health
curl http://admin.localhost:3000/api/v1/health
```

Each should print `{"status":"ok","database":"ok"}`. A `503` with `SERVICE_UNAVAILABLE` means the
database isn't reachable (is Supabase running?).

When you're done, stop Supabase with `npx supabase stop`. Your data is kept for the next start.

## Everyday commands

| Command                 | What it does                                                         |
| ----------------------- | -------------------------------------------------------------------- |
| `npm run dev`           | Start the app in development mode                                    |
| `npm run lint`          | ESLint                                                               |
| `npm run typecheck`     | TypeScript checks                                                    |
| `npm test`              | Unit tests (Vitest)                                                  |
| `npm run build`         | Production build                                                     |
| `npm run format`        | Format all files with Prettier                                       |
| `npm run db:test`       | Check the database rules (constraints, triggers, Row Level Security) |
| `npm install <package>` | Add a dependency                                                     |

### Database test data

`db:test` inserts test rows and doesn't remove them, so a second run fails on duplicate data.
Reset the **local** database first:

```bash
npx prisma migrate reset --force
```

This deletes all data and reapplies the migrations. Only ever run it against the local database.

## Troubleshooting

| Problem                                                                                                 | Cause and fix                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`                     | Docker Desktop isn't running. Start it, wait until it's ready, then run `npx supabase start` again.                                                                                                                                                         |
| `DockerLifecycleInspectError` right after starting Docker                                               | Docker wasn't fully started yet. Wait a minute and run the command again.                                                                                                                                                                                   |
| `Cannot resolve environment variable: DIRECT_URL`                                                       | `.env` is missing. Repeat setup step 2.                                                                                                                                                                                                                     |
| `Can't reach database server at 127.0.0.1:54322`                                                        | Supabase isn't running. Run `npx supabase start`.                                                                                                                                                                                                           |
| The server stops at once with `Missing or invalid environment variables: ...`                           | The app checks its variables when it starts (T-SY-04). `(missing)`: add the named variable to `.env` (setup step 2). `(invalid)`: the value isn't a full address, e.g. `http://localhost:3000` for `STOREFRONT_URL`, `postgresql://...` for `DATABASE_URL`. |
| Every page answers `Not found`                                                                          | You're on an address the app doesn't serve, such as `127.0.0.1`. Use `localhost:3000` or `admin.localhost:3000`, matching `STOREFRONT_URL` and `DASHBOARD_URL`.                                                                                             |
| `Ports are not available ... bind: An attempt was made to access a socket in a way forbidden` (Windows) | Windows has reserved the Supabase ports. Check with `netsh interface ipv4 show excludedportrange protocol=tcp`; if 54321-54325 is inside a range, run `net stop winnat` then `net start winnat` in an Administrator terminal and start Supabase again.      |
| Imports from `src/generated/prisma` not found                                                           | Run `npx prisma generate`.                                                                                                                                                                                                                                  |
| `db:test` fails with `duplicate key value`                                                              | Test data from a previous run. Reset as shown in [Database test data](#database-test-data).                                                                                                                                                                 |
| Image pulls fail with `429 Too Many Requests` or `TLS handshake timeout`                                | Network or registry hiccup during the first start. Run `npx supabase start` again; it continues where it stopped.                                                                                                                                           |

## Deployment (demo)

The demo runs on one private Vercel Hobby project built from this repository (D-155), with the
database on the Supabase project `beauty-store-demo` (Stockholm). Vercel builds and deploys
production whenever `main` changes; other branches are not built (CI checks them).

The project has **two domains**, both added under Settings → Domains: the storefront address and
the dashboard address: `beauty-store-eg.vercel.app` and `beauty-store-eg-admin.vercel.app`.
Copy `DATABASE_URL` and `DIRECT_URL` from Supabase → Connect, never from your local `.env`.

| Setting                          | Value                                                                                                                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root Directory                   | the repository root                                                                                                                                                                 |
| Node.js Version                  | 22.x, the same as CI                                                                                                                                                                |
| Ignored Build Step               | "Only build production"                                                                                                                                                             |
| Deployment Protection            | Vercel Authentication on "All Deployments" until phase 13 (D-151)                                                                                                                   |
| Region                           | `arn1` (Stockholm), next to the database, set by `vercel.json` (D-153, D-154)                                                                                                       |
| Production environment variables | `DATABASE_URL` (transaction pooler, port 6543), `DIRECT_URL` (session pooler, port 5432), `STOREFRONT_URL`, `DASHBOARD_URL` (`https://`, no trailing slash), `NEXT_PUBLIC_SITE_URL` |

Environment variables are scoped to **Production** only; mark secrets as Sensitive.
`NEXT_PUBLIC_SITE_URL` is read at build time; after changing it, redeploy. Any address other than
`STOREFRONT_URL` and `DASHBOARD_URL`, including Vercel's per-deployment URLs, answers 404.

Migrations are applied to the demo database by hand until phase 5 (D-152): run
`npx prisma migrate deploy` with `DIRECT_URL` set to the demo's session pooler string.

Check a deployment: in a private window, each address shows the Vercel login page; signed in,
`https://<address>/api/v1/health` answers `{"status":"ok","database":"ok"}` on both, the dashboard
address opens `/admin`, and `/admin` on the storefront address answers `Not found`.

## Working on the project

- One short-lived branch per task (`feat/...`, `fix/...`), Conventional Commits, `main` always deployable.
- Project rules (money handling, security, permissions) and the definition of done are in
  [`CLAUDE.md`](CLAUDE.md); task status is in [`docs/progress.md`](docs/progress.md).
