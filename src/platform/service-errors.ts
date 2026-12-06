import type { FieldError, Money, OutOfStockItem } from "@/shared";
import { AppError } from "./errors";

// Typed service errors (task 5.2, architecture section on errors, BE-01).
//
// Services throw these when a business rule says no. Each one is an
// AppError, so the route wrapper already turns it into the right status and
// error body; the status lives in one place, the error catalog in
// src/shared/errors.ts (D-123). A typed error adds two things over
// `new AppError("OUT_OF_STOCK")`:
// - the data the client needs is a required constructor argument, so it
//   can't be forgotten (the cart needs `available` to fix a quantity);
// - tests and callers can check the kind of error with `instanceof`.
//
// The message argument replaces the catalog's default user message; it is
// shown to the user, so never put internal details in it.
//
// Request-level errors (UNAUTHENTICATED, FORBIDDEN, ORIGIN_NOT_ALLOWED,
// MALFORMED_REQUEST, VALIDATION_FAILED) come from the route wrapper and stay
// plain AppErrors. PRICE_CHANGED gets its class with the checkout quote in
// phase 8.

// Missing, or belongs to someone else: the same answer for both, so an ID
// can't be used to probe other customers' records (BE-03, T-AZ-02).
export class NotFoundError extends AppError<"NOT_FOUND"> {
  constructor(message?: string) {
    super("NOT_FOUND", { message });
    this.name = "NotFoundError";
  }
}

// An admin edit based on an outdated `version` or `expectedStock` (AD-02,
// AD-05, api-contracts section 5).
export class StaleVersionError extends AppError<"STALE_VERSION"> {
  constructor(message?: string) {
    super("STALE_VERSION", { message });
    this.name = "StaleVersionError";
  }
}

// A status change the order's current status doesn't allow (FL-07).
export class InvalidStatusTransitionError extends AppError<"INVALID_STATUS_TRANSITION"> {
  constructor(message?: string) {
    super("INVALID_STATUS_TRANSITION", { message });
    this.name = "InvalidStatusTransitionError";
  }
}

// Not enough stock for one or more lines; one item per line (ST-12).
export class OutOfStockError extends AppError<"OUT_OF_STOCK"> {
  constructor(items: OutOfStockItem[], message?: string) {
    super("OUT_OF_STOCK", { message, details: items });
    this.name = "OutOfStockError";
  }
}

// Payment retry or cancel on an order that has already moved on.
export class OrderAlreadyProcessedError extends AppError<"ORDER_ALREADY_PROCESSED"> {
  constructor(message?: string) {
    super("ORDER_ALREADY_PROCESSED", { message });
    this.name = "OrderAlreadyProcessedError";
  }
}

// Would deactivate or demote the last active Admin (T-AZ-04).
export class LastAdminError extends AppError<"LAST_ADMIN"> {
  constructor(message?: string) {
    super("LAST_ADMIN", { message });
    this.name = "LastAdminError";
  }
}

// A delete blocked because other records use the record (e.g. a brand with
// products).
export class InUseError extends AppError<"IN_USE"> {
  constructor(message?: string) {
    super("IN_USE", { message });
    this.name = "InUseError";
  }
}

// The order total is above the cash-on-delivery maximum.
export class CodNotAvailableError extends AppError<"COD_NOT_AVAILABLE"> {
  constructor(message?: string) {
    super("COD_NOT_AVAILABLE", { message });
    this.name = "CodNotAvailableError";
  }
}

// Delivery to the governorate is turned off.
export class GovernorateNotAvailableError extends AppError<"GOVERNORATE_NOT_AVAILABLE"> {
  constructor(message?: string) {
    super("GOVERNORATE_NOT_AVAILABLE", { message });
    this.name = "GovernorateNotAvailableError";
  }
}

// A refund larger than what was paid minus earlier refunds; tells the
// dashboard how much can still be refunded (D-031).
export class RefundExceedsPaidError extends AppError<"REFUND_EXCEEDS_PAID"> {
  constructor(refundable: Money, message?: string) {
    super("REFUND_EXCEEDS_PAID", { message, details: { refundable } });
    this.name = "RefundExceedsPaidError";
  }
}

// A return outside the return window without an override reason.
export class ReturnWindowClosedError extends AppError<"RETURN_WINDOW_CLOSED"> {
  constructor(message?: string) {
    super("RETURN_WINDOW_CLOSED", { message });
    this.name = "ReturnWindowClosedError";
  }
}

// The same Idempotency-Key sent with a different request body (D-127).
export class IdempotencyKeyReusedError extends AppError<"IDEMPOTENCY_KEY_REUSED"> {
  constructor(message?: string) {
    super("IDEMPOTENCY_KEY_REUSED", { message });
    this.name = "IdempotencyKeyReusedError";
  }
}

// A reset, verification or invite link that is wrong, used or expired; one
// answer for all three, so a link can't be probed (T-AU-04).
export class InvalidOrExpiredTokenError extends AppError<"INVALID_OR_EXPIRED_TOKEN"> {
  constructor(message?: string) {
    super("INVALID_OR_EXPIRED_TOKEN", { message });
    this.name = "InvalidOrExpiredTokenError";
  }
}

// Activation rules not met; one item per missing thing (AD-02).
export class ProductNotActivatableError extends AppError<"PRODUCT_NOT_ACTIVATABLE"> {
  constructor(missing: FieldError[], message?: string) {
    super("PRODUCT_NOT_ACTIVATABLE", { message, details: missing });
    this.name = "ProductNotActivatableError";
  }
}

// Too many attempts; the client may try again after `retryAfterSeconds`
// (D-129, T-AU-03).
export class RateLimitedError extends AppError<"RATE_LIMITED"> {
  constructor(retryAfterSeconds: number, message?: string) {
    super("RATE_LIMITED", { message, retryAfterSeconds });
    this.name = "RateLimitedError";
  }
}

// Staff account locked after failed sign-ins (AD-01, T-AU-06).
export class AccountLockedError extends AppError<"ACCOUNT_LOCKED"> {
  constructor(message?: string) {
    super("ACCOUNT_LOCKED", { message });
    this.name = "AccountLockedError";
  }
}

// Paymob returned an error or timed out; the order is kept and can be
// retried. `cause` keeps the provider's own error for the server log; it is
// never sent to the client.
export class PaymentProviderError extends AppError<"PAYMENT_PROVIDER_ERROR"> {
  constructor(cause?: unknown, message?: string) {
    super("PAYMENT_PROVIDER_ERROR", { message, cause });
    this.name = "PaymentProviderError";
  }
}
