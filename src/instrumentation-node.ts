import { EnvError, validateEnv } from "@/platform/env";
import { initErrorReporting } from "@/platform/error-reporter";
import { logger } from "@/platform/logger";

// Server start on Node.js (task 5.4), imported by instrumentation.ts only
// when Next.js runs on Node.js, because process.exit doesn't exist on Edge.

export function startServer(): void {
  let env;
  try {
    env = validateEnv();
  } catch (error) {
    if (!(error instanceof EnvError)) throw error;
    // Refuse to start (T-SY-04). Throwing isn't enough: Next.js would log
    // it and keep the server running, answering every request with 500.
    // The message names the variables, never their values.
    logger.fatal({ problems: error.problems }, error.message);
    process.exit(1);
  }
  initErrorReporting(env.SENTRY_DSN);
}
