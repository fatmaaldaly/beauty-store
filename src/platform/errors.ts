import {
  ERROR_CODES,
  type ErrorCode,
  type ErrorDetail,
  type ErrorResponse,
} from "@/shared";
import { REQUEST_ID_HEADER } from "./request-id";

// An error the client is meant to see: services throw it, the route wrapper
// turns it into the standard error response (D-123). Anything else that is
// thrown counts as unexpected and becomes INTERNAL_ERROR.
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details?: ErrorDetail[];

  constructor(
    code: ErrorCode,
    options: { message?: string; details?: ErrorDetail[] } = {},
  ) {
    super(options.message ?? ERROR_CODES[code].message);
    this.name = "AppError";
    this.code = code;
    this.details = options.details;
  }
}

// Builds the error response for anything that was thrown. Unexpected errors
// are logged in full on the server and reach the client only as a generic
// INTERNAL_ERROR with the request ID, never their message or stack (T-SY-03).
export function errorResponse(error: unknown, requestId: string): Response {
  let code: ErrorCode = "INTERNAL_ERROR";
  let message: string = ERROR_CODES.INTERNAL_ERROR.message;
  let details: ErrorDetail[] | undefined;

  if (error instanceof AppError) {
    code = error.code;
    message = error.message;
    details = error.details;
  } else {
    // Phase 5 task 4 replaces this with the Pino logger and Sentry.
    console.error(`[${requestId}] Unexpected error:`, error);
  }

  const body: ErrorResponse = {
    error: {
      code,
      message,
      ...(details?.length ? { details } : {}),
      requestId,
    },
  };

  return Response.json(body, {
    status: ERROR_CODES[code].status,
    headers: { "Cache-Control": "no-store", [REQUEST_ID_HEADER]: requestId },
  });
}
