import {
  ERROR_CODES,
  type ErrorCode,
  type ErrorDetailsFor,
  type ErrorResponse,
} from "@/shared";
import { REQUEST_ID_HEADER } from "./request-id";

export type AppErrorOptions<C extends ErrorCode> = {
  message?: string;
  // Only codes listed in ERROR_DETAILS take details, each in its own shape
  // (D-157); for any other code this is `never`, so passing it won't compile.
  details?: ErrorDetailsFor<C>;
  // Seconds until the client may try again, sent as `Retry-After`
  // (RATE_LIMITED only, api-contracts section 2).
  retryAfterSeconds?: C extends "RATE_LIMITED" ? number : never;
  // What went wrong underneath (e.g. the payment provider's error). Logged
  // on the server for 5xx errors, never sent to the client.
  cause?: unknown;
};

// An error the client is meant to see: services throw it (usually as one of
// the typed errors in service-errors.ts), the route wrapper turns it into the
// standard error response (D-123). Anything else that is thrown counts as
// unexpected and becomes INTERNAL_ERROR.
export class AppError<C extends ErrorCode = ErrorCode> extends Error {
  readonly code: C;
  readonly details?: ErrorDetailsFor<C>;
  readonly retryAfterSeconds?: number;

  constructor(code: C, options: AppErrorOptions<C> = {}) {
    super(options.message ?? ERROR_CODES[code].message, {
      cause: options.cause,
    });
    this.name = "AppError";
    this.code = code;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

// Builds the error response for anything that was thrown. Unexpected errors
// are logged in full on the server and reach the client only as a generic
// INTERNAL_ERROR with the request ID, never their message or stack (T-SY-03).
export function errorResponse(error: unknown, requestId: string): Response {
  const headers = new Headers({
    "Cache-Control": "no-store",
    [REQUEST_ID_HEADER]: requestId,
  });

  if (!(error instanceof AppError)) {
    // Phase 5 task 4 replaces this with the Pino logger and Sentry.
    console.error(`[${requestId}] Unexpected error:`, error);
    error = new AppError("INTERNAL_ERROR");
  }
  const { code, message, details, retryAfterSeconds } = error as AppError;
  const status = ERROR_CODES[code].status;

  // A 5xx AppError (payment provider down, database unreachable) is our
  // problem, not the client's, so it is logged with its cause. 4xx errors
  // are the client's and aren't logged here.
  if (status >= 500 && code !== "INTERNAL_ERROR") {
    console.error(
      `[${requestId}] ${code}:`,
      (error as AppError).cause ?? error,
    );
  }

  if (retryAfterSeconds !== undefined) {
    // Whole seconds, rounded up, so a client never retries too early.
    headers.set(
      "Retry-After",
      String(Math.max(1, Math.ceil(retryAfterSeconds))),
    );
  }

  // The code and its details were matched when the AppError was built, so
  // the body fits one member of ErrorResponse (a test parses every body).
  const body = {
    error: {
      code,
      message,
      ...(hasContent(details) ? { details } : {}),
      requestId,
    },
  } as ErrorResponse;

  return Response.json(body, { status, headers });
}

// An empty list says nothing, so it is left out like a missing one.
function hasContent(details: unknown): boolean {
  if (details === undefined) return false;
  return !Array.isArray(details) || details.length > 0;
}
