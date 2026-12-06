import { z } from "zod";
import { Money } from "./money";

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

// What `details` holds depends on the code (D-157). Codes not listed here
// have no details. Frontends check `code` first and then get typed details.

// One invalid field (VALIDATION_FAILED), or one unmet rule
// (PRODUCT_NOT_ACTIVATABLE): `path` names the field, `code` the problem.
export const FieldError = z.object({
  path: z.string(),
  code: z.string(),
  message: z.string(),
});
export type FieldError = z.infer<typeof FieldError>;

// One cart or order line that can't be filled (api-contracts section 9).
export const OutOfStockItem = z.object({
  variantId: z.string(),
  requested: z.number().int(),
  available: z.number().int(),
});
export type OutOfStockItem = z.infer<typeof OutOfStockItem>;

export const ERROR_DETAILS = {
  VALIDATION_FAILED: z.array(FieldError),
  PRODUCT_NOT_ACTIVATABLE: z.array(FieldError),
  OUT_OF_STOCK: z.array(OutOfStockItem),
  // How much can still be refunded: paid minus earlier refunds.
  REFUND_EXCEEDS_PAID: z.object({ refundable: Money }),
  // PRICE_CHANGED gets `{ quote }` with the checkout quote schema (phase 8).
} as const satisfies Partial<Record<ErrorCode, z.ZodType>>;

export type CodeWithDetails = keyof typeof ERROR_DETAILS;
export type ErrorDetailsFor<C extends ErrorCode> = C extends CodeWithDetails
  ? z.infer<(typeof ERROR_DETAILS)[C]>
  : never;

function errorBody<C extends z.ZodType, D extends z.ZodType>(
  code: C,
  details: D,
) {
  return z.object({
    error: z.object({
      code,
      message: z.string(),
      details: details.optional(),
      requestId: z.string(),
    }),
  });
}

type CodeWithoutDetails = Exclude<ErrorCode, CodeWithDetails>;
const CODES_WITHOUT_DETAILS = Object.keys(ERROR_CODES).filter(
  (code) => !(code in ERROR_DETAILS),
) as [CodeWithoutDetails, ...CodeWithoutDetails[]];

// Standard error body (D-123): one member per code that has details, and one
// for all the others. `details` is left out when there is nothing to say.
// A new entry in ERROR_DETAILS needs a member here too (a test checks it).
export const ErrorResponse = z.union([
  errorBody(z.literal("VALIDATION_FAILED"), ERROR_DETAILS.VALIDATION_FAILED),
  errorBody(
    z.literal("PRODUCT_NOT_ACTIVATABLE"),
    ERROR_DETAILS.PRODUCT_NOT_ACTIVATABLE,
  ),
  errorBody(z.literal("OUT_OF_STOCK"), ERROR_DETAILS.OUT_OF_STOCK),
  errorBody(
    z.literal("REFUND_EXCEEDS_PAID"),
    ERROR_DETAILS.REFUND_EXCEEDS_PAID,
  ),
  errorBody(z.enum(CODES_WITHOUT_DETAILS), z.never()),
]);
export type ErrorResponse = z.infer<typeof ErrorResponse>;
