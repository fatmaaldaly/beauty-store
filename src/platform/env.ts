import { z } from "zod";

// Environment check at startup (architecture section 7, TH-13, T-SY-04).
// src/instrumentation.ts runs it once before the server takes requests; a
// missing or invalid variable stops the server with a message that names
// it, so a misconfigured deployment fails at once, not at the first payment.
//
// Only the variables the app uses today are here. Each phase adds its own
// when it starts using them (Paymob in phase 8, Resend in task 6, ...), so
// local development and CI don't need values for features that don't exist.
// Messages name variables, never their values: values can be secrets.

// A web address: http or https only (Zod alone would accept
// "localhost:3000", reading "localhost" as the scheme).
const url = z.url({ protocol: /^https?$/ });

const ServerEnv = z.object({
  // Pooled connection for the app (D-083); DIRECT_URL is only for the
  // Prisma CLI, so the app doesn't need it.
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  // The two addresses (D-121, D-155).
  STOREFRONT_URL: url,
  DASHBOARD_URL: url,
  // Error tracking (D-087); without it, errors are only logged.
  SENTRY_DSN: url.optional(),
});

export type ServerEnv = z.infer<typeof ServerEnv>;

export class EnvError extends Error {
  constructor(readonly problems: string[]) {
    super(
      `Missing or invalid environment variables: ${problems.join(", ")}. ` +
        "See .env.example and README.md.",
    );
    this.name = "EnvError";
  }
}

export function validateEnv(
  env: Record<string, string | undefined> = process.env,
): ServerEnv {
  // A blank value (`SENTRY_DSN=` in .env) counts as not set.
  const values = Object.fromEntries(
    Object.keys(ServerEnv.shape).map((name) => [name, env[name] || undefined]),
  );
  const result = ServerEnv.safeParse(values);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = String(issue.path[0]);
    return values[name] === undefined
      ? `${name} (missing)`
      : `${name} (invalid)`;
  });
  throw new EnvError([...new Set(problems)]);
}
