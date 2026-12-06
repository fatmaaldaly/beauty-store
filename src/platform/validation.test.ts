import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import { z } from "zod";
import type { ErrorResponse } from "@/shared";
import { route, type RouteParams } from "./route";
import { queryObject } from "./validation";

// Step D of task 5.1: Zod validation in the route wrapper (BE-04, D-123,
// D-156). Bodies, query strings and path params are checked before the
// handler runs; invalid input is 422 VALIDATION_FAILED with every problem in
// `details`, unparseable JSON is 400 MALFORMED_REQUEST.

const STORE = "http://localhost:3000";

beforeEach(() => {
  vi.stubEnv("STOREFRONT_URL", STORE);
  vi.stubEnv("DASHBOARD_URL", "http://admin.localhost:3000");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// A request that passes the Origin and JSON check (step C), so these tests
// reach validation.
function post(body: string, path = "/api/v1/test") {
  return new Request(`${STORE}${path}`, {
    method: "POST",
    headers: { origin: STORE, "content-type": "application/json" },
    body,
  });
}

function get(path: string) {
  return new Request(`${STORE}${path}`);
}

function context(params: Record<string, string> = {}) {
  return { params: Promise.resolve(params) };
}

async function errorOf(response: Response) {
  return ((await response.json()) as ErrorResponse).error;
}

const Address = z.strictObject({
  phone: z
    .string()
    .regex(/^01[0125][0-9]{8}$/, "Enter an Egyptian mobile number."),
  city: z.string().min(1, "Enter a city."),
});

const Checkout = z.strictObject({
  email: z.email("Enter a valid email."),
  address: Address,
  lines: z
    .array(
      z.strictObject({
        variantId: z.string(),
        quantity: z.number().int().min(1).max(10),
      }),
    )
    .min(1),
});

const validCheckout = {
  email: "mona@example.com",
  address: { phone: "01012345678", city: "Cairo" },
  lines: [{ variantId: "v1", quantity: 2 }],
};

describe("body", () => {
  it("gives the handler the parsed body", async () => {
    const seen = vi.fn();
    const handler = route({
      group: "store",
      access: "public",
      body: Checkout,
      handler: async ({ body }) => {
        seen(body);
        return { ok: true };
      },
    });

    const response = await handler(
      post(JSON.stringify(validCheckout)),
      context(),
    );

    expect(response.status).toBe(200);
    expect(seen).toHaveBeenCalledWith(validCheckout);
  });

  it.each([
    ["broken JSON", "{ not json"],
    ["an empty body", ""],
  ])("answers 400 MALFORMED_REQUEST to %s", async (_, raw) => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "store",
      access: "public",
      body: Checkout,
      handler,
    })(post(raw), context());

    expect(response.status).toBe(400);
    const error = await errorOf(response);
    expect(error.code).toBe("MALFORMED_REQUEST");
    expect(error.requestId).toBe(response.headers.get("x-request-id"));
    expect(handler).not.toHaveBeenCalled();
  });

  it("lists every invalid field, nested paths included", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "store",
      access: "public",
      body: Checkout,
      handler,
    })(
      post(
        JSON.stringify({
          ...validCheckout,
          email: "not-an-email",
          address: { phone: "0101234", city: "Cairo" },
          lines: [{ variantId: "v1", quantity: 11 }],
        }),
      ),
      context(),
    );

    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.code).toBe("VALIDATION_FAILED");
    expect(error.requestId).toBe(response.headers.get("x-request-id"));
    expect(error.details).toEqual([
      {
        path: "email",
        code: "INVALID_FORMAT",
        message: "Enter a valid email.",
      },
      {
        path: "address.phone",
        code: "INVALID_FORMAT",
        message: "Enter an Egyptian mobile number.",
      },
      {
        path: "lines.0.quantity",
        code: "TOO_BIG",
        message: expect.any(String),
      },
    ]);
    expect(handler).not.toHaveBeenCalled();
  });

  // R-002: prices come from the server, so a client-sent price is refused.
  it("rejects unknown fields such as a client-sent price", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "store",
      access: "public",
      body: Checkout,
      handler,
    })(post(JSON.stringify({ ...validCheckout, price: "1.00" })), context());

    expect(response.status).toBe(422);
    const error = await errorOf(response);
    expect(error.details).toEqual([
      expect.objectContaining({ path: "", code: "UNRECOGNIZED_KEYS" }),
    ]);
    expect(handler).not.toHaveBeenCalled();
  });

  it("rejects a JSON value of the wrong kind", async () => {
    const response = await route({
      group: "store",
      access: "public",
      body: Checkout,
      handler: async () => 1,
    })(post("[1, 2]"), context());

    expect(response.status).toBe(422);
    expect((await errorOf(response)).details).toEqual([
      expect.objectContaining({ path: "", code: "INVALID_TYPE" }),
    ]);
  });

  it("uses a schema's own code for a custom check", async () => {
    const Phone = z.strictObject({
      phone: z.string().refine((value) => /^01[0125][0-9]{8}$/.test(value), {
        message:
          "Enter an Egyptian mobile number starting with 010, 011, 012 or 015.",
        params: { code: "INVALID_PHONE" },
      }),
    });
    const response = await route({
      group: "store",
      access: "public",
      body: Phone,
      handler: async () => 1,
    })(post(JSON.stringify({ phone: "0191234567" })), context());

    expect((await errorOf(response)).details).toEqual([
      {
        path: "phone",
        code: "INVALID_PHONE",
        message:
          "Enter an Egyptian mobile number starting with 010, 011, 012 or 015.",
      },
    ]);
  });

  it("doesn't read the body when the route has no body schema", async () => {
    const seen = vi.fn();
    const response = await route({
      group: "store",
      access: "public",
      handler: async ({ body, request }) => {
        seen(body, request.bodyUsed);
        return 1;
      },
    })(post("{ not json"), context());

    expect(response.status).toBe(200);
    expect(seen).toHaveBeenCalledWith(undefined, false);
  });

  it("runs after the Origin check: a forged request gets 403, not 422", async () => {
    const forged = new Request(`${STORE}/api/v1/test`, {
      method: "POST",
      headers: {
        origin: "https://evil.example",
        "content-type": "application/json",
      },
      body: "{}",
    });
    const response = await route({
      group: "store",
      access: "public",
      body: Checkout,
      handler: async () => 1,
    })(forged, context());

    expect(response.status).toBe(403);
    expect((await errorOf(response)).code).toBe("ORIGIN_NOT_ALLOWED");
  });
});

describe("query", () => {
  const Listing = z.strictObject({
    page: z.coerce.number().int().min(1).default(1),
    brand: z.union([z.string(), z.array(z.string())]).optional(),
  });

  it("coerces values and applies defaults", async () => {
    const seen = vi.fn();
    const handler = route({
      group: "store",
      access: "public",
      query: Listing,
      handler: async ({ query }) => {
        seen(query);
        return 1;
      },
    });

    await handler(get("/api/v1/admin/products?page=2"), context());
    await handler(get("/api/v1/admin/products"), context());

    expect(seen.mock.calls).toEqual([[{ page: 2 }], [{ page: 1 }]]);
  });

  it("answers 422 to an invalid or unknown query value", async () => {
    const handler = vi.fn(async () => 1);
    const wrapped = route({
      group: "store",
      access: "public",
      query: Listing,
      handler,
    });

    for (const path of ["/x?page=abc", "/x?page=0", "/x?sort=evil"]) {
      const response = await wrapped(get(path), context());
      expect(response.status).toBe(422);
      expect((await errorOf(response)).code).toBe("VALIDATION_FAILED");
    }
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("params", () => {
  const ById = z.strictObject({ id: z.uuid("Not a valid ID.") });

  it("gives the handler the validated params", async () => {
    const id = "0b5c3a52-7d6e-4c1f-9a3b-2e4f6a8b0c1d";
    const seen = vi.fn();
    await route({
      group: "store",
      access: "public",
      params: ById,
      handler: async ({ params }) => {
        seen(params);
        return 1;
      },
    })(get(`/api/v1/orders/${id}`), context({ id }));

    expect(seen).toHaveBeenCalledWith({ id });
  });

  it("answers 422 to an invalid path param before the handler runs", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "store",
      access: "public",
      params: ById,
      handler,
    })(get("/api/v1/orders/42"), context({ id: "42" }));

    expect(response.status).toBe(422);
    expect((await errorOf(response)).details).toEqual([
      { path: "id", code: "INVALID_FORMAT", message: "Not a valid ID." },
    ]);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("handler types", () => {
  it("types the context from the schemas", () => {
    route({
      group: "store",
      access: "public",
      body: Checkout,
      query: z.strictObject({ page: z.coerce.number() }),
      handler: async ({ body, query, params }) => {
        expectTypeOf(body.address.phone).toEqualTypeOf<string>();
        expectTypeOf(query.page).toEqualTypeOf<number>();
        expectTypeOf(params).toEqualTypeOf<RouteParams>();
        return 1;
      },
    });

    route({
      group: "store",
      access: "public",
      handler: async ({ body, query }) => {
        expectTypeOf(body).toEqualTypeOf<undefined>();
        expectTypeOf(query).toEqualTypeOf<undefined>();
        return 1;
      },
    });
  });
});

describe("queryObject", () => {
  it("turns a repeated key into an array", () => {
    expect(queryObject(`${STORE}/x?brand=a&brand=b&brand=c&page=2`)).toEqual({
      brand: ["a", "b", "c"],
      page: "2",
    });
  });

  it("keeps __proto__ as a plain field, not the object's prototype", () => {
    const query = queryObject(`${STORE}/x?__proto__=evil&__proto__=again`);
    expect(Object.getPrototypeOf(query)).toBe(Object.prototype);
    expect(Object.keys(query)).toEqual(["__proto__"]);
  });

  it("rejects __proto__ as an unknown query field", async () => {
    const handler = vi.fn(async () => 1);
    const response = await route({
      group: "store",
      access: "public",
      query: z.strictObject({ page: z.coerce.number().optional() }),
      handler,
    })(get("/x?__proto__=evil"), context());

    expect(response.status).toBe(422);
    expect(handler).not.toHaveBeenCalled();
  });
});
