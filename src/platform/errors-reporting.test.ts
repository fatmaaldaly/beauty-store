import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, errorResponse } from "./errors";
import { NotFoundError, PaymentProviderError } from "./service-errors";

// Task 5.4: which errors reach Sentry (BE-14, NFR-32). Server errors (5xx)
// are reported with their request ID; client errors (4xx) are not.

const reporter = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock("./error-reporter", () => reporter);

beforeEach(() => {
  reporter.reportError.mockClear();
});

describe("reporting", () => {
  it("reports an unexpected error", () => {
    const error = new Error("boom");
    errorResponse(error, "req_1");
    expect(reporter.reportError).toHaveBeenCalledWith(error, {
      requestId: "req_1",
    });
  });

  it("reports a 5xx AppError's cause, not the wrapper", () => {
    const cause = new Error("provider timeout");
    errorResponse(new PaymentProviderError(cause), "req_2");
    expect(reporter.reportError).toHaveBeenCalledWith(cause, {
      requestId: "req_2",
    });
  });

  it("reports a 5xx AppError without a cause as itself", () => {
    const error = new AppError("SERVICE_UNAVAILABLE");
    errorResponse(error, "req_3");
    expect(reporter.reportError).toHaveBeenCalledWith(error, {
      requestId: "req_3",
    });
  });

  it.each([
    new NotFoundError(),
    new AppError("VALIDATION_FAILED"),
    new AppError("RATE_LIMITED", { retryAfterSeconds: 5 }),
  ])("doesn't report a client error ($code)", (error) => {
    errorResponse(error, "req_4");
    expect(reporter.reportError).not.toHaveBeenCalled();
  });
});
