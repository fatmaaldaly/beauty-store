import { Writable } from "node:stream";
import { describe, expect, it } from "vitest";
import { createLogger } from "./logger";
import { runWithRequestContext } from "./request-context";

// Task 5.4: structured JSON logs (D-096, BE-14). T-SY-06: logging a request
// that contains a password and a cookie writes them redacted.

// A logger that writes into an array instead of stdout.
function capture() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()));
      done();
    },
  });
  return { logger: createLogger(stream), lines };
}

describe("T-SY-06", () => {
  it("redacts the password and cookie of a logged request", () => {
    const { logger, lines } = capture();

    logger.info(
      {
        request: {
          method: "POST",
          path: "/api/v1/store/auth/sign-in",
          headers: {
            cookie: "__Host-customer_session=9f2c1e",
            authorization: "Bearer abc.def",
          },
          body: { email: "mona@example.com", password: "hunter2-secret" },
        },
      },
      "Sign-in attempt",
    );

    const text = JSON.stringify(lines);
    expect(text).not.toContain("hunter2-secret");
    expect(text).not.toContain("9f2c1e");
    expect(text).not.toContain("abc.def");
    expect(text).not.toContain("mona@example.com");
    expect(lines[0]).toMatchObject({
      request: {
        method: "POST",
        headers: { cookie: "[REDACTED]", authorization: "[REDACTED]" },
        body: { email: "m***@example.com", password: "[REDACTED]" },
      },
    });
  });
});

describe("format", () => {
  it("writes one JSON object per line with level, time and message", () => {
    const { logger, lines } = capture();
    logger.warn({ orderId: "o1" }, "Low stock");

    expect(lines[0]).toEqual({
      level: "warn",
      time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      orderId: "o1",
      msg: "Low stock",
    });
  });

  it("scrubs the message text too", () => {
    const { logger, lines } = capture();
    logger.info("Reset email sent to mona@example.com");
    expect(lines[0].msg).toBe("Reset email sent to m***@example.com");
  });

  it("logs an error with its type, message and stack, scrubbed", () => {
    const { logger, lines } = capture();
    logger.error({ err: new TypeError("bad phone 01012345678") }, "Failed");

    const err = lines[0].err as Record<string, string>;
    expect(err.type).toBe("TypeError");
    expect(err.message).toBe("bad phone 01*******78");
    expect(err.stack).toContain("TypeError");
    expect(JSON.stringify(lines)).not.toContain("01012345678");
  });
});

describe("request ID (NFR-32)", () => {
  it("is added to every line written while a request is handled", async () => {
    const { logger, lines } = capture();

    logger.info("before");
    await runWithRequestContext({ requestId: "req_1" }, async () => {
      logger.info("inside");
      await new Promise((resolve) => setTimeout(resolve, 1));
      logger.info("after an await");
    });

    expect(lines.map((line) => line.requestId)).toEqual([
      undefined,
      "req_1",
      "req_1",
    ]);
  });

  it("isn't written twice when the line already names one", async () => {
    const { logger, lines } = capture();
    await runWithRequestContext({ requestId: "req_1" }, async () => {
      logger.error({ requestId: "req_2" }, "explicit");
    });
    expect(lines[0].requestId).toBe("req_2");
    expect(JSON.stringify(lines[0]).match(/requestId/g)).toHaveLength(1);
  });
});
