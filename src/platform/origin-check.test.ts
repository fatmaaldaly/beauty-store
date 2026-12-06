import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "./logger";
import type { ErrorResponse } from "@/shared";
import { route, type RouteAccess, type RouteGroup } from "./route";

// A signed-in Admin, so admin routes get past the session check (step E)
// and these tests reach the handler when the Origin check allows them.
vi.mock("./session", () => ({
  getCustomerSession: async () => null,
  getStaffSession: async () => ({
    sessionId: "s1",
    staffUserId: "u1",
    role: "ADMIN",
    permissions: new Set(["catalog.write"]),
  }),
}));

// The least each group must declare (step E).
const ACCESS: Record<RouteGroup, RouteAccess> = {
  store: { group: "store", access: "public" },
  admin: { group: "admin", permission: "catalog.write" },
  integrations: { group: "integrations" },
  health: { group: "health" },
};

// Step C of task 5.1: the CSRF check (TH-03, D-076, D-121, D-156).
// T-AU-11: a data-changing request with a foreign or missing Origin, a
// form-encoded body, or the storefront's Origin on an admin route is rejected
// with ORIGIN_NOT_ALLOWED before anything happens.

const STORE = "http://localhost:3000";
const ADMIN = "http://admin.localhost:3000";

beforeEach(() => {
  vi.stubEnv("STOREFRONT_URL", STORE);
  vi.stubEnv("DASHBOARD_URL", ADMIN);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

type Options = {
  method?: string;
  origin?: string | null;
  contentType?: string | null;
};

function request(
  group: RouteGroup,
  { method = "POST", origin, contentType = "application/json" }: Options = {},
) {
  const headers = new Headers();
  const defaultOrigin = group === "admin" ? ADMIN : STORE;
  const sentOrigin = origin === undefined ? defaultOrigin : origin;
  if (sentOrigin !== null) headers.set("origin", sentOrigin);
  if (contentType !== null) headers.set("content-type", contentType);
  const hasBody = method !== "GET" && method !== "HEAD";
  return new Request("http://localhost:3000/api/v1/x", {
    method,
    headers,
    body: hasBody ? "{}" : undefined,
  });
}

// Runs a request through a wrapped handler and reports whether the handler
// ran: a rejected request must have no effect at all.
async function send(group: RouteGroup, options?: Options) {
  const handler = vi.fn(async () => ({ ok: true }));
  const wrapped = route({ ...ACCESS[group], handler });
  const response = await wrapped(request(group, options), {
    params: Promise.resolve({}),
  });
  return { response, handlerRan: handler.mock.calls.length > 0 };
}

async function expectRejected(group: RouteGroup, options: Options) {
  const { response, handlerRan } = await send(group, options);
  expect(response.status).toBe(403);
  const body = (await response.json()) as ErrorResponse;
  expect(body.error.code).toBe("ORIGIN_NOT_ALLOWED");
  expect(body.error.requestId).toMatch(/^req_/);
  expect(handlerRan).toBe(false);
}

async function expectAllowed(group: RouteGroup, options: Options) {
  const { response, handlerRan } = await send(group, options);
  expect(response.status).toBe(200);
  expect(handlerRan).toBe(true);
}

describe.each(["POST", "PUT", "PATCH", "DELETE"])("%s", (method) => {
  describe("storefront routes", () => {
    it("allow the storefront's own Origin with a JSON body", async () => {
      await expectAllowed("store", { method });
    });

    it("reject a foreign Origin", async () => {
      await expectRejected("store", { method, origin: "https://evil.example" });
    });

    it("reject a missing Origin", async () => {
      await expectRejected("store", { method, origin: null });
    });

    it("reject the dashboard's Origin", async () => {
      await expectRejected("store", { method, origin: ADMIN });
    });
  });

  describe("admin routes", () => {
    it("allow the dashboard's own Origin with a JSON body", async () => {
      await expectAllowed("admin", { method });
    });

    it("reject the storefront's Origin", async () => {
      await expectRejected("admin", { method, origin: STORE });
    });

    it("reject a missing Origin", async () => {
      await expectRejected("admin", { method, origin: null });
    });
  });
});

describe("Origin matching is exact", () => {
  it.each([
    ["null", "null"], // sandboxed iframes and some redirects send this
    ["https instead of http", "https://localhost:3000"],
    ["another port", "http://localhost:3001"],
    ["a longer host", "http://localhost:3000.evil.example"],
    ["a subdomain", "http://evil.localhost:3000"],
    ["a trailing slash", "http://localhost:3000/"],
    ["a path", "http://localhost:3000/api"],
    ["upper case", "HTTP://LOCALHOST:3000"],
    ["empty", ""],
  ])("rejects %s", async (_, origin) => {
    await expectRejected("store", { origin });
  });
});

// Forged forms from other sites can only send these types.
describe("JSON only", () => {
  it.each([
    "application/x-www-form-urlencoded",
    "multipart/form-data; boundary=x",
    "text/plain",
    "application/json-patch+json",
    "",
  ])("rejects Content-Type %s even with the right Origin", async (type) => {
    await expectRejected("store", { contentType: type });
  });

  it("rejects a request without a Content-Type", async () => {
    await expectRejected("store", { contentType: null });
  });

  it.each([
    "application/json",
    "application/json; charset=utf-8",
    "Application/JSON",
  ])("accepts %s", async (type) => {
    await expectAllowed("store", { contentType: type });
  });
});

// D-156: browsers don't send Origin on same-site GET requests, and reads
// don't change data, so GET and HEAD aren't checked.
describe("requests that don't change data", () => {
  it.each(["GET", "HEAD"])(
    "%s passes without an Origin or Content-Type",
    async (method) => {
      await expectAllowed("store", {
        method,
        origin: null,
        contentType: null,
      });
      await expectAllowed("admin", {
        method,
        origin: null,
        contentType: null,
      });
    },
  );

  it("treats the method name case-insensitively", async () => {
    // A lower-case "post" must not slip through as "not a mutation".
    const handler = vi.fn(async () => 1);
    const wrapped = route({ group: "store", access: "public", handler });
    const forged = new Request("http://localhost:3000/api/v1/x", {
      method: "post",
      headers: { origin: "https://evil.example" },
      body: "{}",
    });

    const response = await wrapped(forged, { params: Promise.resolve({}) });

    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });
});

// Webhooks and the daily job are called by Paymob and Vercel Cron, which send
// no browser Origin; they prove themselves with a signature or secret instead.
describe("integration and health routes", () => {
  it("are not Origin-checked", async () => {
    await expectAllowed("integrations", {
      origin: null,
      contentType: "application/json",
    });
    await expectAllowed("health", { origin: null, contentType: null });
  });
});

describe("configuration", () => {
  it("fails closed when the expected address is missing", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    vi.stubEnv("STOREFRONT_URL", "");

    const { response, handlerRan } = await send("store");

    expect(response.status).toBe(500);
    expect(handlerRan).toBe(false);
  });
});
