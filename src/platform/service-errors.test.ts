import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "./logger";
import { ERROR_CODES, ErrorResponse, type ErrorCode } from "@/shared";
import { AppError, errorResponse } from "./errors";
import * as serviceErrors from "./service-errors";
import {
  AccountLockedError,
  CodNotAvailableError,
  GovernorateNotAvailableError,
  IdempotencyKeyReusedError,
  InUseError,
  InvalidOrExpiredTokenError,
  InvalidStatusTransitionError,
  LastAdminError,
  NotFoundError,
  OrderAlreadyProcessedError,
  OutOfStockError,
  PaymentProviderError,
  ProductNotActivatableError,
  RateLimitedError,
  RefundExceedsPaidError,
  ReturnWindowClosedError,
  StaleVersionError,
} from "./service-errors";

// Task 5.2: typed service errors (BE-01, BE-04, D-123, D-157). Each one maps
// to its catalog status and code through the same errorResponse the route
// wrapper uses, and carries the details its code defines.

const REQUEST_ID = "req_test";

afterEach(() => {
  vi.restoreAllMocks();
});

async function bodyOf(response: Response) {
  return (await response.json()) as ErrorResponse;
}

const money = { amount: "120.50", currency: "EGP" } as const;

// Every typed error with the arguments it needs and the code it must give.
const CASES: [string, AppError, ErrorCode][] = [
  ["NotFoundError", new NotFoundError(), "NOT_FOUND"],
  ["StaleVersionError", new StaleVersionError(), "STALE_VERSION"],
  [
    "InvalidStatusTransitionError",
    new InvalidStatusTransitionError(),
    "INVALID_STATUS_TRANSITION",
  ],
  [
    "OutOfStockError",
    new OutOfStockError([{ variantId: "v1", requested: 3, available: 1 }]),
    "OUT_OF_STOCK",
  ],
  [
    "OrderAlreadyProcessedError",
    new OrderAlreadyProcessedError(),
    "ORDER_ALREADY_PROCESSED",
  ],
  ["LastAdminError", new LastAdminError(), "LAST_ADMIN"],
  ["InUseError", new InUseError(), "IN_USE"],
  ["CodNotAvailableError", new CodNotAvailableError(), "COD_NOT_AVAILABLE"],
  [
    "GovernorateNotAvailableError",
    new GovernorateNotAvailableError(),
    "GOVERNORATE_NOT_AVAILABLE",
  ],
  [
    "RefundExceedsPaidError",
    new RefundExceedsPaidError(money),
    "REFUND_EXCEEDS_PAID",
  ],
  [
    "ReturnWindowClosedError",
    new ReturnWindowClosedError(),
    "RETURN_WINDOW_CLOSED",
  ],
  [
    "IdempotencyKeyReusedError",
    new IdempotencyKeyReusedError(),
    "IDEMPOTENCY_KEY_REUSED",
  ],
  [
    "InvalidOrExpiredTokenError",
    new InvalidOrExpiredTokenError(),
    "INVALID_OR_EXPIRED_TOKEN",
  ],
  [
    "ProductNotActivatableError",
    new ProductNotActivatableError([
      { path: "images", code: "REQUIRED", message: "Add at least one image." },
    ]),
    "PRODUCT_NOT_ACTIVATABLE",
  ],
  ["RateLimitedError", new RateLimitedError(60), "RATE_LIMITED"],
  ["AccountLockedError", new AccountLockedError(), "ACCOUNT_LOCKED"],
  [
    "PaymentProviderError",
    new PaymentProviderError(),
    "PAYMENT_PROVIDER_ERROR",
  ],
];

describe.each(CASES)("%s", (name, error, code) => {
  it("is an AppError with its own name and code", () => {
    expect(error).toBeInstanceOf(AppError);
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe(name);
    expect(error.code).toBe(code);
  });

  it("answers with the catalog's status and default message", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const response = errorResponse(error, REQUEST_ID);
    const body = await bodyOf(response);

    expect(response.status).toBe(ERROR_CODES[code].status);
    expect(body.error.code).toBe(code);
    expect(body.error.message).toBe(ERROR_CODES[code].message);
    // The body matches the shared contract for its code (D-157).
    expect(ErrorResponse.safeParse(body).success).toBe(true);
  });
});

it("every business error in the catalog has a typed error", () => {
  // Raised by the route wrapper or the platform, not by services.
  const requestLevel: ErrorCode[] = [
    "MALFORMED_REQUEST",
    "UNAUTHENTICATED",
    "TWO_FACTOR_REQUIRED",
    "FORBIDDEN",
    "ORIGIN_NOT_ALLOWED",
    "VALIDATION_FAILED",
    "SERVICE_UNAVAILABLE",
    "INTERNAL_ERROR",
  ];
  // Gets its typed error with the checkout quote in phase 8.
  const later: ErrorCode[] = ["PRICE_CHANGED"];

  const covered = CASES.map(([, , code]) => code);
  const expected = (Object.keys(ERROR_CODES) as ErrorCode[]).filter(
    (code) => !requestLevel.includes(code) && !later.includes(code),
  );
  expect(covered.sort()).toEqual(expected.sort());
  // And CASES lists every class the module exports.
  expect(CASES.map(([name]) => name).sort()).toEqual(
    Object.keys(serviceErrors).sort(),
  );
});

describe("details", () => {
  it("OutOfStockError names each line and what's available", async () => {
    const items = [
      { variantId: "v1", requested: 3, available: 1 },
      { variantId: "v2", requested: 2, available: 0 },
    ];
    const body = await bodyOf(
      errorResponse(new OutOfStockError(items), REQUEST_ID),
    );
    expect(body.error.details).toEqual(items);
  });

  it("RefundExceedsPaidError gives the refundable amount as Money", async () => {
    const body = await bodyOf(
      errorResponse(new RefundExceedsPaidError(money), REQUEST_ID),
    );
    expect(body.error.details).toEqual({ refundable: money });
  });

  it("ProductNotActivatableError lists what's missing", async () => {
    const missing = [
      { path: "images", code: "REQUIRED", message: "Add at least one image." },
      { path: "variants", code: "REQUIRED", message: "Add a variant." },
    ];
    const body = await bodyOf(
      errorResponse(new ProductNotActivatableError(missing), REQUEST_ID),
    );
    expect(body.error.details).toEqual(missing);
  });

  it("an empty list is left out", async () => {
    const body = await bodyOf(
      errorResponse(new OutOfStockError([]), REQUEST_ID),
    );
    expect(body.error).not.toHaveProperty("details");
  });

  it("a custom message replaces the default", async () => {
    const body = await bodyOf(
      errorResponse(
        new InUseError("This brand still has products."),
        REQUEST_ID,
      ),
    );
    expect(body.error.message).toBe("This brand still has products.");
  });
});

describe("Retry-After", () => {
  it.each([
    [60, "60"],
    [0.2, "1"], // never 0: the client would retry at once
    [59.1, "60"], // rounded up, never too early
  ])("RateLimitedError(%s) sends Retry-After %s", (seconds, header) => {
    const response = errorResponse(new RateLimitedError(seconds), REQUEST_ID);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe(header);
  });

  it("is not sent by other errors", () => {
    const response = errorResponse(new AccountLockedError(), REQUEST_ID);
    expect(response.headers.get("retry-after")).toBeNull();
  });
});

describe("logging", () => {
  it("logs a 5xx error's cause on the server but never sends it", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    const cause = new Error("paymob: secret_key=sk_live_123 rejected");

    const response = errorResponse(new PaymentProviderError(cause), REQUEST_ID);
    const text = await response.text();

    expect(response.status).toBe(502);
    expect(text).not.toContain("sk_live_123");
    expect(text).not.toContain("paymob");
    expect(log).toHaveBeenCalledWith(
      { requestId: REQUEST_ID, code: "PAYMENT_PROVIDER_ERROR", err: cause },
      "Server error",
    );
  });

  it("doesn't log 4xx errors: they are the client's", () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    errorResponse(new NotFoundError(), REQUEST_ID);
    errorResponse(new StaleVersionError(), REQUEST_ID);
    expect(log).not.toHaveBeenCalled();
  });
});

// D-157: the shared ErrorResponse schema is the contract frontends rely on.
describe("ErrorResponse contract", () => {
  it("accepts a body from every code in the catalog", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    for (const code of Object.keys(ERROR_CODES) as ErrorCode[]) {
      const body = await bodyOf(errorResponse(new AppError(code), REQUEST_ID));
      expect(ErrorResponse.safeParse(body).success, code).toBe(true);
    }
  });

  it("refuses details in the wrong shape for their code", () => {
    const fieldList = [{ path: "x", code: "Y", message: "z" }];
    const wrong = [
      { code: "OUT_OF_STOCK", details: fieldList },
      { code: "REFUND_EXCEEDS_PAID", details: [] },
      { code: "REFUND_EXCEEDS_PAID", details: { refundable: { amount: 5 } } },
      { code: "NOT_FOUND", details: fieldList }, // no details for this code
      { code: "MADE_UP", details: undefined }, // not in the catalog
    ];
    for (const { code, details } of wrong) {
      const body = {
        error: { code, message: "m", details, requestId: REQUEST_ID },
      };
      expect(ErrorResponse.safeParse(body).success, code).toBe(false);
    }
  });
});

describe("types", () => {
  it("only lets a code carry its own details", () => {
    // @ts-expect-error NOT_FOUND has no details
    new AppError("NOT_FOUND", { details: [] });
    new AppError("OUT_OF_STOCK", {
      // @ts-expect-error OUT_OF_STOCK details are stock items, not field errors
      details: [{ path: "x", code: "Y", message: "z" }],
    });
    // @ts-expect-error only RATE_LIMITED sends Retry-After
    new AppError("ACCOUNT_LOCKED", { retryAfterSeconds: 60 });
    // @ts-expect-error the refundable amount is Money, not a number
    new RefundExceedsPaidError(120.5);
  });
});
