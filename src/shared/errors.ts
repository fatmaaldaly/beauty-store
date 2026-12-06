import { z } from "zod";

// The error code catalog (D-123, api-contracts section 2). Frontends decide what
// to show from the code, never by parsing the message. The messages are safe
// defaults for users; a thrown error may replace them with a more specific one.
export const ERROR_CODES = {
  MALFORMED_REQUEST: {
    status: 400,
    message: "The request could not be read.",
  },
  UNAUTHENTICATED: { status: 401, message: "Please sign in." },
  TWO_FACTOR_REQUIRED: {
    status: 401,
    message: "Enter your two-factor authentication code.",
  },
  FORBIDDEN: {
    status: 403,
    message: "You don't have permission to do this.",
  },
  ORIGIN_NOT_ALLOWED: {
    status: 403,
    message: "This request isn't allowed from here.",
  },
  NOT_FOUND: { status: 404, message: "Not found." },
  STALE_VERSION: {
    status: 409,
    message: "Someone else changed this. Reload and try again.",
  },
  INVALID_STATUS_TRANSITION: {
    status: 409,
    message: "This status change isn't allowed.",
  },
  OUT_OF_STOCK: {
    status: 409,
    message: "Some items don't have enough stock.",
  },
  PRICE_CHANGED: {
    status: 409,
    message: "The total has changed. Please review your order.",
  },
  ORDER_ALREADY_PROCESSED: {
    status: 409,
    message: "This order has already moved on.",
  },
  LAST_ADMIN: {
    status: 409,
    message: "There must always be at least one active Admin.",
  },
  IN_USE: {
    status: 409,
    message: "This can't be deleted because other records use it.",
  },
  VALIDATION_FAILED: { status: 422, message: "Some fields are invalid." },
  COD_NOT_AVAILABLE: {
    status: 422,
    message: "Cash on delivery isn't available for this order total.",
  },
  GOVERNORATE_NOT_AVAILABLE: {
    status: 422,
    message: "We don't deliver to this governorate.",
  },
  REFUND_EXCEEDS_PAID: {
    status: 422,
    message: "The refund is larger than the amount that can be refunded.",
  },
  RETURN_WINDOW_CLOSED: {
    status: 422,
    message: "The return window for this order has closed.",
  },
  IDEMPOTENCY_KEY_REUSED: {
    status: 422,
    message: "This request key was already used for a different request.",
  },
  INVALID_OR_EXPIRED_TOKEN: {
    status: 422,
    message: "This link is invalid or has expired.",
  },
  PRODUCT_NOT_ACTIVATABLE: {
    status: 422,
    message: "This product can't be activated yet.",
  },
  RATE_LIMITED: {
    status: 429,
    message: "Too many attempts. Please wait and try again.",
  },
  ACCOUNT_LOCKED: {
    status: 429,
    message: "This account is temporarily locked. Please try again later.",
  },
  PAYMENT_PROVIDER_ERROR: {
    status: 502,
    message: "The payment service didn't respond. Please try again.",
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    message: "Service temporarily unavailable.",
  },
  INTERNAL_ERROR: {
    status: 500,
    message: "Something went wrong. Please try again.",
  },
} as const satisfies Record<string, { status: number; message: string }>;

export type ErrorCode = keyof typeof ERROR_CODES;

// One invalid field, or one item in a business error such as OUT_OF_STOCK.
export const ErrorDetail = z.object({
  path: z.string(),
  code: z.string(),
  message: z.string(),
});
export type ErrorDetail = z.infer<typeof ErrorDetail>;

// Standard error body (D-123). `details` only when there are any.
export const ErrorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(ErrorDetail).optional(),
    requestId: z.string(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponse>;
