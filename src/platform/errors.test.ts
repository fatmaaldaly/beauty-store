import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "./logger";
import { ERROR_CODES, ErrorResponse } from "@/shared";
import { AppError, errorResponse } from "./errors";

// Step A of task 5.1: one error format for every error (D-123, BE-01, BE-04).
const REQUEST_ID = "req_test123";

async function bodyOf(response: Response) {
  return (await response.json()) as ErrorResponse;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AppError", () => {
  it("uses the status from the error catalog", async () => {
    const response = errorResponse(new AppError("NOT_FOUND"), REQUEST_ID);

    expect(response.status).toBe(404);
    const body = await bodyOf(response);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.requestId).toBe(REQUEST_ID);
  });

  it("falls back to the catalog's message when none is given", async () => {
    const body = await bodyOf(
      errorResponse(new AppError("FORBIDDEN"), REQUEST_ID),
    );
    expect(body.error.message).toBe(ERROR_CODES.FORBIDDEN.message);
  });

  it("passes field details through for validation errors", async () => {
    const details = [
      { path: "address.phone", code: "INVALID_PHONE", message: "Bad phone." },
    ];
    const response = errorResponse(
      new AppError("VALIDATION_FAILED", { details }),
      REQUEST_ID,
    );

    expect(response.status).toBe(422);
    expect((await bodyOf(response)).error.details).toEqual(details);
  });

  it("leaves details out when there are none", async () => {
    const body = await bodyOf(
      errorResponse(new AppError("NOT_FOUND"), REQUEST_ID),
    );
    expect(body.error).not.toHaveProperty("details");
  });
});

// T-SY-03: an unexpected error never leaks internals to the client.
describe("unexpected errors", () => {
  it("becomes INTERNAL_ERROR with the request ID and a generic message", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const leaky = new Error(
      "connect failed: postgresql://postgres:s3cret@db.example:5432",
    );

    const response = errorResponse(leaky, REQUEST_ID);
    const text = await response.text();

    expect(response.status).toBe(500);
    const body = JSON.parse(text) as ErrorResponse;
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.requestId).toBe(REQUEST_ID);
    expect(body.error.message).toBe(ERROR_CODES.INTERNAL_ERROR.message);
    // Nothing from the original error reaches the response.
    expect(text).not.toContain("s3cret");
    expect(text).not.toContain("postgresql");
    expect(text).not.toContain("at "); // no stack trace lines
  });

  it("logs the original error on the server, with the request ID", () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => {});
    const original = new Error("boom");

    errorResponse(original, REQUEST_ID);

    expect(log).toHaveBeenCalledWith(
      { requestId: REQUEST_ID, code: "INTERNAL_ERROR", err: original },
      "Server error",
    );
  });

  it("handles things that aren't Error objects", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    const response = errorResponse("just a string", REQUEST_ID);

    expect(response.status).toBe(500);
    expect((await bodyOf(response)).error.code).toBe("INTERNAL_ERROR");
  });
});

describe("every error response", () => {
  it("is JSON that matches the shared ErrorResponse schema", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => {});
    for (const error of [new AppError("RATE_LIMITED"), new Error("x")]) {
      const response = errorResponse(error, REQUEST_ID);
      expect(response.headers.get("content-type")).toContain(
        "application/json",
      );
      expect(ErrorResponse.safeParse(await response.json()).success).toBe(true);
    }
  });

  it("carries the request ID in a header too", () => {
    const response = errorResponse(new AppError("NOT_FOUND"), REQUEST_ID);
    expect(response.headers.get("x-request-id")).toBe(REQUEST_ID);
  });

  it("is never cached", () => {
    const response = errorResponse(new AppError("NOT_FOUND"), REQUEST_ID);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("error catalog", () => {
  it("uses only 4xx and 5xx statuses", () => {
    for (const { status } of Object.values(ERROR_CODES)) {
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(600);
    }
  });
});
