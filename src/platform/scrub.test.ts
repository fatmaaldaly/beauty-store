import { describe, expect, it } from "vitest";
import { REDACTED, scrub, scrubString } from "./scrub";

// Task 5.4: scrubbing for logs and Sentry (TH-13, TH-16, security
// checklist: passwords, tokens, cookies, card data, full emails and phones).

describe("sensitive fields", () => {
  it.each([
    "password",
    "newPassword",
    "passwordHash",
    "token",
    "resetToken",
    "cookie",
    "set-cookie",
    "authorization",
    "Authorization",
    "apiKey",
    "api_key",
    "secret",
    "PAYMOB_SECRET_KEY",
    "cardNumber",
    "cvv",
    "otp",
    "signature",
    "hmac",
    "sessionId",
    "SENTRY_DSN",
  ])("redacts %s whatever its value", (key) => {
    expect(scrub({ [key]: "value-123", [`${key}List`]: ["a"] })).toEqual({
      [key]: REDACTED,
      [`${key}List`]: REDACTED,
    });
  });

  it("redacts inside nested objects and arrays", () => {
    const input = {
      request: {
        headers: { cookie: "customer_session=abc", accept: "application/json" },
        body: { email: "x", password: "hunter2" },
      },
      attempts: [{ token: "t1" }, { token: "t2" }],
    };

    expect(scrub(input)).toEqual({
      request: {
        headers: { cookie: REDACTED, accept: "application/json" },
        body: { email: "x", password: REDACTED },
      },
      attempts: [{ token: REDACTED }, { token: REDACTED }],
    });
  });

  it("keeps ordinary fields, numbers, booleans and null", () => {
    const input = { orderId: "o1", quantity: 3, paid: false, note: null };
    expect(scrub(input)).toEqual(input);
  });

  it("never changes the original", () => {
    const input = { password: "hunter2", nested: { token: "t" } };
    scrub(input);
    expect(input).toEqual({ password: "hunter2", nested: { token: "t" } });
  });

  it("copes with circular references", () => {
    const input: Record<string, unknown> = { name: "a" };
    input.self = input;
    expect(scrub(input)).toEqual({ name: "a", self: "[Circular]" });
  });
});

describe("personal data in text", () => {
  it.each([
    ["mona.ali@example.com", "m***@example.com"],
    ["Contact MONA@Example.COM now", "Contact M***@Example.COM now"],
  ])("masks the email in %s", (input, output) => {
    expect(scrubString(input)).toBe(output);
  });

  it.each([
    ["01012345678", "01*******78"],
    ["call 0111 234 5678 today", "call 01*******78 today"],
    ["+201512345678", "20********78"],
    ["+20 10 1234 5678", "20********78"],
  ])("masks the mobile number in %s", (input, output) => {
    expect(scrubString(input)).toBe(output);
  });

  it.each([
    ["4111111111111111", "41**********1111"],
    ["card 4111 1111 1111 1111 declined", "card 41**********1111 declined"],
    ["5555-5555-5555-4444", "55**********4444"],
  ])("masks the card number in %s", (input, output) => {
    expect(scrubString(input)).toBe(output);
  });

  it("leaves IDs, amounts and short numbers alone", () => {
    const text =
      "order 0b5c3a52-7d6e-4c1f-9a3b-2e4f6a8b0c1d total 350.00 qty 2";
    expect(scrubString(text)).toBe(text);
  });

  it("applies to strings anywhere in an object", () => {
    expect(
      scrub({ detail: { message: "unique email mona@example.com" } }),
    ).toEqual({ detail: { message: "unique email m***@example.com" } });
  });
});

describe("errors", () => {
  it("stay errors, with message, stack and cause scrubbed", () => {
    const cause = new Error("user mona@example.com not found");
    const error = new Error("lookup failed for 01012345678", { cause });

    const { err } = scrub({ err: error });

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBe(error);
    expect(err.message).toBe("lookup failed for 01*******78");
    expect(err.stack).toContain("lookup failed for 01*******78");
    expect(err.stack).not.toContain("01012345678");
    expect((err.cause as Error).message).toBe(
      "user m***@example.com not found",
    );
    expect(error.message).toBe("lookup failed for 01012345678"); // untouched
  });

  it("keep their kind and scrub their own fields", () => {
    class DbError extends Error {
      meta = { target: ["email"], value: "mona@example.com", token: "t" };
    }
    const { err } = scrub({ err: new DbError("unique constraint failed") });

    expect(err).toBeInstanceOf(DbError);
    expect(err.meta).toEqual({
      target: ["email"],
      value: "m***@example.com",
      token: "[REDACTED]",
    });
  });
});
