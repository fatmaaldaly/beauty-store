import { describe, expect, it } from "vitest";
import { EnvError, validateEnv } from "./env";

// Task 5.4: environment check at startup (architecture section 7, TH-13).
// T-SY-04: the app refuses to start with a missing variable, naming it.

const VALID = {
  DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  STOREFRONT_URL: "http://localhost:3000",
  DASHBOARD_URL: "http://admin.localhost:3000",
};

function problemsOf(env: Record<string, string | undefined>) {
  try {
    validateEnv(env);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvError);
    return error as EnvError;
  }
  throw new Error("expected validateEnv to throw");
}

describe("T-SY-04", () => {
  it.each(["DATABASE_URL", "STOREFRONT_URL", "DASHBOARD_URL"])(
    "refuses to start without %s, naming it",
    (name) => {
      const error = problemsOf({ ...VALID, [name]: undefined });
      expect(error.problems).toEqual([`${name} (missing)`]);
      expect(error.message).toContain(`${name} (missing)`);
    },
  );

  it("names every problem at once", () => {
    const error = problemsOf({ DATABASE_URL: VALID.DATABASE_URL });
    expect(error.problems).toEqual([
      "STOREFRONT_URL (missing)",
      "DASHBOARD_URL (missing)",
    ]);
  });

  it("treats a blank value as missing", () => {
    const error = problemsOf({ ...VALID, STOREFRONT_URL: "" });
    expect(error.problems).toEqual(["STOREFRONT_URL (missing)"]);
  });

  it.each([
    ["DATABASE_URL", "mysql://user:pw@host/db"],
    ["DATABASE_URL", "not a url"],
    ["STOREFRONT_URL", "localhost:3000"],
    ["SENTRY_DSN", "not-a-dsn"],
  ])("refuses an invalid %s", (name, value) => {
    expect(problemsOf({ ...VALID, [name]: value }).problems).toEqual([
      `${name} (invalid)`,
    ]);
  });

  // TH-13: the message ends up in logs; a value could be a secret.
  it("never puts a value in the message", () => {
    const secret = "postgres-with-password-s3cret";
    const error = problemsOf({ ...VALID, DATABASE_URL: secret });
    expect(error.message).not.toContain("s3cret");
  });
});

describe("valid environments", () => {
  it("returns the values", () => {
    expect(validateEnv(VALID)).toEqual(VALID);
  });

  it("starts without SENTRY_DSN; errors are then only logged", () => {
    expect(
      validateEnv({ ...VALID, SENTRY_DSN: "" }).SENTRY_DSN,
    ).toBeUndefined();
  });

  it("accepts a SENTRY_DSN", () => {
    const dsn = "https://abc123@o1.ingest.de.sentry.io/42";
    expect(validateEnv({ ...VALID, SENTRY_DSN: dsn }).SENTRY_DSN).toBe(dsn);
  });

  it("ignores variables it doesn't know", () => {
    expect(validateEnv({ ...VALID, PAYMOB_SECRET_KEY: "" })).toEqual(VALID);
  });
});
