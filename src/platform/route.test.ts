import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "./logger";
import type { ErrorResponse } from "@/shared";
import { AppError } from "./errors";
import { currentRequestId } from "./request-context";
import { route } from "./route";

// Step B of task 5.1: the basic route wrapper. Every request gets an ID
// (NFR-32), successes use the `data` envelope (D-122), anything thrown
// becomes the standard error response (D-123).

const REQUEST_ID_PATTERN = /^req_[0-9a-f]{32}$/;

function get(path = "/api/v1/test") {
  return new Request(`http://localhost:3000${path}`);
}

// What Next.js passes as the second argument to a route handler.
function context(params: Record<string, string> = {}) {
  return { params: Promise.resolve(params) };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("successful requests", () => {
  it("wraps the handler's result in the data envelope", async () => {
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => ({ id: "p1", name: "Lipstick" }),
    });

    const response = await handler(get(), context());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({
      data: { id: "p1", name: "Lipstick" },
    });
  });

  it("is not cached unless the handler says otherwise", async () => {
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => ({}),
    });
    const response = await handler(get(), context());
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("passes a Response from the handler through unchanged", async () => {
    const handler = route({
      group: "health",
      handler: async () =>
        Response.json({ status: "ok" }, { status: 201, headers: { a: "b" } }),
    });

    const response = await handler(get(), context());

    expect(response.status).toBe(201);
    expect(response.headers.get("a")).toBe("b");
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("adds the request ID even to a Response with read-only headers", async () => {
    const handler = route({
      group: "store",
      access: "public",
      // Response.redirect() (like fetch() responses) has immutable headers.
      handler: async () => Response.redirect("http://localhost:3000/x", 307),
    });

    const response = await handler(get(), context());

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/x");
    expect(response.headers.get("x-request-id")).toMatch(REQUEST_ID_PATTERN);
  });

  it("gives the handler the request, its ID and the route params", async () => {
    const seen = vi.fn();
    const handler = route({
      group: "store",
      access: "public",
      handler: async (ctx) => {
        seen(ctx);
        return null;
      },
    });
    const request = get();

    const response = await handler(request, context({ id: "42" }));

    const ctx = seen.mock.calls[0][0];
    expect(ctx.request).toBe(request);
    expect(ctx.params).toEqual({ id: "42" });
    expect(ctx.requestId).toBe(response.headers.get("x-request-id"));
  });
});

describe("request ID", () => {
  // Services and repositories find it without being passed it (the logger
  // adds it to every line, NFR-32).
  it("is available to everything the handler calls", async () => {
    const seen: (string | undefined)[] = [];
    const deepInAService = async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      seen.push(currentRequestId());
    };
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => {
        await deepInAService();
        return 1;
      },
    });

    const response = await handler(get(), context());

    expect(seen).toEqual([response.headers.get("x-request-id")]);
    expect(currentRequestId()).toBeUndefined();
  });

  it("is on every response, success or error", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const ok = route({
      group: "store",
      access: "public",
      handler: async () => 1,
    });
    const fails = route({
      group: "store",
      access: "public",
      handler: async () => {
        throw new Error("boom");
      },
    });

    for (const handler of [ok, fails]) {
      const response = await handler(get(), context());
      expect(response.headers.get("x-request-id")).toMatch(REQUEST_ID_PATTERN);
    }
  });

  it("is new for every request", async () => {
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => 1,
    });
    const first = await handler(get(), context());
    const second = await handler(get(), context());
    expect(first.headers.get("x-request-id")).not.toBe(
      second.headers.get("x-request-id"),
    );
  });

  it("is the same in the header and in the error body", async () => {
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => {
        throw new AppError("NOT_FOUND");
      },
    });

    const response = await handler(get(), context());
    const body = (await response.json()) as ErrorResponse;

    expect(body.error.requestId).toBe(response.headers.get("x-request-id"));
  });
});

describe("errors from the handler", () => {
  it("turns an AppError into its catalog status and code", async () => {
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => {
        throw new AppError("OUT_OF_STOCK");
      },
    });

    const response = await handler(get(), context());

    expect(response.status).toBe(409);
    expect(((await response.json()) as ErrorResponse).error.code).toBe(
      "OUT_OF_STOCK",
    );
  });

  // T-SY-03 through the wrapper.
  it("turns an unexpected error into INTERNAL_ERROR without leaking it", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => {
        throw new Error("password=s3cret");
      },
    });

    const response = await handler(get(), context());
    const text = await response.text();

    expect(response.status).toBe(500);
    expect(text).toContain("INTERNAL_ERROR");
    expect(text).not.toContain("s3cret");
    // The log line carries the same ID as the response.
    expect(log.mock.calls[0][0]).toMatchObject({
      requestId: response.headers.get("x-request-id"),
    });
  });

  it("also catches a failure while reading the route params", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const handler = route({
      group: "store",
      access: "public",
      handler: async () => 1,
    });

    const response = await handler(get(), {
      params: Promise.reject(new Error("bad params")),
    });

    expect(response.status).toBe(500);
  });
});
