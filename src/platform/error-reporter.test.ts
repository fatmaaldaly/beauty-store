import type { ErrorEvent } from "@sentry/node";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Task 5.4: Sentry with scrubbing (D-087, TH-16, NFR-32). Sentry itself is
// replaced by a fake, so nothing is sent.

const sentry = vi.hoisted(() => {
  const scope = { setTag: vi.fn() };
  return {
    scope,
    init: vi.fn(),
    captureException: vi.fn(),
    flush: vi.fn(async () => true),
    withScope: vi.fn((fn: (s: typeof scope) => void) => fn(scope)),
  };
});
vi.mock("@sentry/node", () => sentry);

// next/server's after() only works inside a request; outside one it throws,
// and the reporter then flushes at once.
vi.mock("next/server", () => ({
  after: () => {
    throw new Error("outside a request");
  },
}));

async function freshReporter() {
  vi.resetModules();
  return import("./error-reporter");
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("without SENTRY_DSN", () => {
  it("doesn't start Sentry, and reportError does nothing", async () => {
    const { initErrorReporting, reportError } = await freshReporter();
    initErrorReporting(undefined);
    reportError(new Error("boom"), { requestId: "req_1" });

    expect(sentry.init).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });
});

describe("with SENTRY_DSN", () => {
  const DSN = "https://abc@o1.ingest.de.sentry.io/42";

  it("starts Sentry collecting no user data or HTTP traffic", async () => {
    const { initErrorReporting } = await freshReporter();
    initErrorReporting(DSN);

    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        dsn: DSN,
        tracesSampleRate: 0,
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
        },
        beforeSend: expect.any(Function),
        beforeBreadcrumb: expect.any(Function),
      }),
    );
  });

  it("reports the error tagged with its request ID and sends it", async () => {
    const { initErrorReporting, reportError } = await freshReporter();
    initErrorReporting(DSN);
    const error = new Error("boom");

    reportError(error, { requestId: "req_1" });

    expect(sentry.scope.setTag).toHaveBeenCalledWith("requestId", "req_1");
    expect(sentry.captureException).toHaveBeenCalledWith(error);
    expect(sentry.flush).toHaveBeenCalled();
  });

  it("scrubs every event before it is sent", async () => {
    const { initErrorReporting } = await freshReporter();
    initErrorReporting(DSN);
    const { beforeSend } = sentry.init.mock.calls[0][0];

    const event = {
      message: "Failed for mona@example.com",
      user: { email: "mona@example.com", ip_address: "1.2.3.4" },
      request: {
        url: "/api/v1/store/orders",
        cookies: { "__Host-customer_session": "abc" },
        headers: { authorization: "Bearer x" },
        data: { password: "hunter2" },
      },
      extra: { token: "t", phone: "01012345678" },
    } as unknown as ErrorEvent;

    const sent = beforeSend(event);
    const text = JSON.stringify(sent);

    expect(sent.user).toBeUndefined();
    expect(sent.request).toEqual({ url: "/api/v1/store/orders" });
    expect(sent.message).toBe("Failed for m***@example.com");
    expect(sent.extra).toEqual({ token: "[REDACTED]", phone: "01*******78" });
    for (const leak of [
      "mona@example.com",
      "hunter2",
      "Bearer",
      "abc",
      "1.2.3.4",
    ]) {
      expect(text).not.toContain(leak);
    }
  });

  it("scrubs breadcrumbs too", async () => {
    const { initErrorReporting } = await freshReporter();
    initErrorReporting(DSN);
    const { beforeBreadcrumb } = sentry.init.mock.calls[0][0];

    expect(
      beforeBreadcrumb({
        message: "GET /reset?token=1",
        data: { token: "1", url: "x" },
      }),
    ).toEqual({
      message: "GET /reset?token=1",
      data: { token: "[REDACTED]", url: "x" },
    });
  });
});
