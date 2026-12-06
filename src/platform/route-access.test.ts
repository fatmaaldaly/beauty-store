import {
  beforeEach,
  afterEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import { z } from "zod";
import type { ErrorResponse, Permission } from "@/shared";
import { logger } from "./logger";
import { route } from "./route";
import type { CustomerSession, StaffSession } from "./session";

// Step E of task 5.1: the session and permission hooks (api-contracts
// section 4 rules 2 and 3, D-126, R-003). Phase 6 fills in the session
// lookups; here they are replaced by fakes so the wrapper's rules can be
// tested: who gets 401, who gets 403, and that nothing runs before the check.

const sessions = vi.hoisted(() => ({
  getCustomerSession: vi.fn(),
  getStaffSession: vi.fn(),
}));
vi.mock("./session", () => sessions);

const STORE = "http://localhost:3000";
const ADMIN = "http://admin.localhost:3000";

const customer: CustomerSession = { sessionId: "cs1", customerId: "c1" };

function staffWith(...permissions: Permission[]): StaffSession {
  return {
    sessionId: "ss1",
    staffUserId: "u1",
    role: "STAFF",
    permissions: new Set(permissions),
  };
}

beforeEach(() => {
  vi.stubEnv("STOREFRONT_URL", STORE);
  vi.stubEnv("DASHBOARD_URL", ADMIN);
  // Nobody signed in unless a test says otherwise.
  sessions.getCustomerSession.mockReset().mockResolvedValue(null);
  sessions.getStaffSession.mockReset().mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function get(base = STORE) {
  return new Request(`${base}/api/v1/test`);
}

function post(base: string, body: string) {
  return new Request(`${base}/api/v1/test`, {
    method: "POST",
    headers: { origin: base, "content-type": "application/json" },
    body,
  });
}

function context() {
  return { params: Promise.resolve({}) };
}

async function codeOf(response: Response) {
  return ((await response.json()) as ErrorResponse).error.code;
}

describe("store routes", () => {
  it("public: runs without looking up a session", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({ group: "store", access: "public", handler })(
      get(),
      context(),
    );

    expect(response.status).toBe(200);
    expect(handler).toHaveBeenCalled();
    expect(sessions.getCustomerSession).not.toHaveBeenCalled();
  });

  it("customer: 401 UNAUTHENTICATED when nobody is signed in", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "store",
      access: "customer",
      handler,
    })(get(), context());

    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("UNAUTHENTICATED");
    expect(handler).not.toHaveBeenCalled();
  });

  it("customer: the handler gets the signed-in customer", async () => {
    sessions.getCustomerSession.mockResolvedValue(customer);
    const seen = vi.fn();
    const response = await route({
      group: "store",
      access: "customer",
      handler: async (ctx) => {
        seen(ctx.customer);
        return 1;
      },
    })(get(), context());

    expect(response.status).toBe(200);
    expect(seen).toHaveBeenCalledWith(customer);
  });

  it("customer-if-signed-in: runs for anyone, with the customer when there is one", async () => {
    const seen = vi.fn();
    const wrapped = route({
      group: "store",
      access: "customer-if-signed-in",
      handler: async (ctx) => {
        seen(ctx.customer);
        return 1;
      },
    });

    const guest = await wrapped(get(), context());
    sessions.getCustomerSession.mockResolvedValue(customer);
    const signedIn = await wrapped(get(), context());

    expect([guest.status, signedIn.status]).toEqual([200, 200]);
    expect(seen.mock.calls).toEqual([[null], [customer]]);
  });

  // D-073: storefront routes read only the customer cookie.
  it("never looks at the staff session", async () => {
    sessions.getStaffSession.mockResolvedValue(staffWith("orders.read"));
    const response = await route({
      group: "store",
      access: "customer",
      handler: async () => 1,
    })(get(), context());

    expect(response.status).toBe(401);
    expect(sessions.getStaffSession).not.toHaveBeenCalled();
  });
});

describe("admin routes", () => {
  it("401 UNAUTHENTICATED when no staff member is signed in", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "admin",
      permission: "orders.read",
      handler,
    })(get(ADMIN), context());

    expect(response.status).toBe(401);
    expect(await codeOf(response)).toBe("UNAUTHENTICATED");
    expect(handler).not.toHaveBeenCalled();
  });

  // TH-04: a Staff member calls an Admin-only endpoint directly.
  it("403 FORBIDDEN when the role lacks the route's permission", async () => {
    sessions.getStaffSession.mockResolvedValue(
      staffWith("orders.read", "catalog.write"),
    );
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "admin",
      permission: "refunds.manage",
      handler,
    })(post(ADMIN, "{}"), context());

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("FORBIDDEN");
    expect(handler).not.toHaveBeenCalled();
  });

  it("runs with the staff session when the role has the permission", async () => {
    const staff = staffWith("orders.read");
    sessions.getStaffSession.mockResolvedValue(staff);
    const seen = vi.fn();
    const response = await route({
      group: "admin",
      permission: "orders.read",
      handler: async (ctx) => {
        seen(ctx.staff);
        return 1;
      },
    })(get(ADMIN), context());

    expect(response.status).toBe(200);
    expect(seen).toHaveBeenCalledWith(staff);
  });

  it("any-staff: any signed-in staff member, whatever their permissions", async () => {
    sessions.getStaffSession.mockResolvedValue(staffWith());
    const response = await route({
      group: "admin",
      permission: "any-staff",
      handler: async () => 1,
    })(get(ADMIN), context());

    expect(response.status).toBe(200);
  });

  // D-073: admin routes read only the staff cookie.
  it("never accepts a customer session", async () => {
    sessions.getCustomerSession.mockResolvedValue(customer);
    const response = await route({
      group: "admin",
      permission: "any-staff",
      handler: async () => 1,
    })(get(ADMIN), context());

    expect(response.status).toBe(401);
    expect(sessions.getCustomerSession).not.toHaveBeenCalled();
  });
});

describe("server routes", () => {
  it.each(["integrations", "health"] as const)(
    "%s: no session lookup",
    async (group) => {
      const response = await route({ group, handler: async () => 1 })(
        get(),
        context(),
      );

      expect(response.status).toBe(200);
      expect(sessions.getCustomerSession).not.toHaveBeenCalled();
      expect(sessions.getStaffSession).not.toHaveBeenCalled();
    },
  );
});

// api-contracts section 4: Origin, then session, then permission, then
// validation. A caller who isn't allowed in never learns the schema.
describe("order of checks", () => {
  const Body = z.strictObject({ name: z.string() });

  it("a forged request is refused before any session lookup", async () => {
    const forged = new Request(`${ADMIN}/api/v1/test`, {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: "{}",
    });
    const response = await route({
      group: "admin",
      permission: "catalog.write",
      handler: async () => 1,
    })(forged, context());

    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe("ORIGIN_NOT_ALLOWED");
    expect(sessions.getStaffSession).not.toHaveBeenCalled();
  });

  it("401 comes before 422 and 400", async () => {
    const wrapped = route({
      group: "store",
      access: "customer",
      body: Body,
      handler: async () => 1,
    });

    for (const body of ['{"wrong":1}', "{ not json"]) {
      const response = await wrapped(post(STORE, body), context());
      expect(response.status).toBe(401);
    }
  });

  it("403 comes before 422", async () => {
    sessions.getStaffSession.mockResolvedValue(staffWith("catalog.read"));
    const response = await route({
      group: "admin",
      permission: "catalog.write",
      body: Body,
      handler: async () => 1,
    })(post(ADMIN, '{"wrong":1}'), context());

    expect(response.status).toBe(403);
  });

  it("validation runs once the caller is allowed in", async () => {
    sessions.getStaffSession.mockResolvedValue(staffWith("catalog.write"));
    const response = await route({
      group: "admin",
      permission: "catalog.write",
      body: Body,
      handler: async () => 1,
    })(post(ADMIN, '{"wrong":1}'), context());

    expect(response.status).toBe(422);
  });

  it("a failing session lookup is a 500, never a way in", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    sessions.getStaffSession.mockRejectedValue(new Error("database down"));
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "admin",
      permission: "any-staff",
      handler,
    })(get(ADMIN), context());

    expect(response.status).toBe(500);
    expect(handler).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

// Until phase 6, the real lookups say nobody is signed in: closed, not open.
describe("session stubs", () => {
  it("find no session", async () => {
    const real = await vi.importActual<typeof import("./session")>("./session");
    const request = get();
    await expect(real.getCustomerSession(request)).resolves.toBeNull();
    await expect(real.getStaffSession(request)).resolves.toBeNull();
  });
});

// For the generated authorization tests (T-AZ-01, phase 6).
describe("declared access", () => {
  it("is readable on the wrapped handler", () => {
    const admin = route({
      group: "admin",
      permission: "refunds.manage",
      handler: async () => 1,
    });
    const store = route({
      group: "store",
      access: "customer",
      handler: async () => 1,
    });
    const health = route({ group: "health", handler: async () => 1 });

    expect(admin.access).toEqual({
      group: "admin",
      permission: "refunds.manage",
    });
    expect(store.access).toEqual({ group: "store", access: "customer" });
    expect(health.access).toEqual({ group: "health" });
  });
});

describe("types", () => {
  it("gives a handler only the sessions its route declared", () => {
    route({
      group: "store",
      access: "customer",
      handler: async (ctx) => {
        expectTypeOf(ctx.customer).toEqualTypeOf<CustomerSession>();
        return 1;
      },
    });
    route({
      group: "store",
      access: "customer-if-signed-in",
      handler: async (ctx) => {
        expectTypeOf(ctx.customer).toEqualTypeOf<CustomerSession | null>();
        return 1;
      },
    });
    route({
      group: "store",
      access: "public",
      handler: async (ctx) => {
        expectTypeOf(ctx).not.toHaveProperty("customer");
        expectTypeOf(ctx).not.toHaveProperty("staff");
        return 1;
      },
    });
    route({
      group: "admin",
      permission: "orders.read",
      handler: async (ctx) => {
        expectTypeOf(ctx.staff).toEqualTypeOf<StaffSession>();
        expectTypeOf(ctx).not.toHaveProperty("customer");
        return 1;
      },
    });
  });

  it("refuses a route that doesn't say who may call it", () => {
    // @ts-expect-error a store route must declare its access
    route({ group: "store", handler: async () => 1 });
    // @ts-expect-error an admin route must declare its permission
    route({ group: "admin", handler: async () => 1 });
    route({
      group: "admin",
      // @ts-expect-error only the 16 named permissions exist
      permission: "orders.delete",
      handler: async () => 1,
    });
    route({
      group: "store",
      // @ts-expect-error a store route can't use a permission
      permission: "orders.read",
      handler: async () => 1,
    });
  });
});
