// Removes secrets and personal data before anything is logged or sent to
// Sentry (BE-14, TH-13, TH-16, security checklist: "Logs and Sentry scrub
// passwords, tokens, cookies, card data, full emails and phones").
//
// Two rules:
// 1. A field whose name looks sensitive is replaced by "[REDACTED]",
//    whatever its value (password, passwordHash, token, cookie, ...).
// 2. In every string, emails, Egyptian mobile numbers and card-like numbers
//    are masked, so they don't leak through error messages either.
// The input is never changed; a scrubbed copy is returned.

export const REDACTED = "[REDACTED]";

const SENSITIVE_KEY =
  /pass(word|wd)?|secret|token|cookie|authori[sz]ation|api[-_]?key|card|cvv|cvc|otp|hash|signature|hmac|dsn|session/i;

// "mona.ali@example.com" → "m***@example.com"
const EMAIL =
  /\b([A-Za-z0-9])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;

// 010 1234 5678, +20 10 1234 5678, 00201012345678 → "01*******78"
const EGYPT_MOBILE = /(?:\+20|0020|\b0)[\s-]?1[0125](?:[\s-]?\d){8}\b/g;

// 13 to 19 digits, optionally in groups: card numbers (never stored, R-004,
// but they could appear in a provider's error message).
const CARD_NUMBER = /\b\d(?:[ -]?\d){12,18}\b/g;

const MAX_DEPTH = 10;

export function scrubString(text: string): string {
  return text
    .replace(EMAIL, "$1***@$2")
    .replace(CARD_NUMBER, (digits) => mask(digits.replace(/\D/g, ""), 4))
    .replace(EGYPT_MOBILE, (phone) => mask(phone.replace(/\D/g, ""), 2));
}

// Keeps the first two and the last `keepEnd` digits.
function mask(digits: string, keepEnd: number): string {
  return (
    digits.slice(0, 2) +
    "*".repeat(Math.max(0, digits.length - 2 - keepEnd)) +
    digits.slice(-keepEnd)
  );
}

export function scrub<T>(value: T): T {
  return scrubValue(value, 0, new WeakSet()) as T;
}

function scrubValue(
  value: unknown,
  depth: number,
  seen: WeakSet<object>,
): unknown {
  if (typeof value === "string") return scrubString(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[Too deep]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => scrubValue(item, depth + 1, seen));
  }
  if (value instanceof Error) {
    // A scrubbed copy that is still an Error of the same kind, because the
    // logger formats errors after scrubbing and reads the type from it. Own
    // fields (e.g. a Prisma error's `meta`) follow the same rules as objects.
    const copy = Object.create(Object.getPrototypeOf(value)) as Error;
    for (const [key, item] of Object.entries(value)) {
      (copy as unknown as Record<string, unknown>)[key] = SENSITIVE_KEY.test(
        key,
      )
        ? REDACTED
        : scrubValue(item, depth + 1, seen);
    }
    copy.message = scrubString(value.message);
    if (value.stack) copy.stack = scrubString(value.stack);
    if (value.cause !== undefined) {
      copy.cause = scrubValue(value.cause, depth + 1, seen);
    }
    return copy;
  }
  if (value instanceof Date) return value;

  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    copy[key] = SENSITIVE_KEY.test(key)
      ? REDACTED
      : scrubValue(item, depth + 1, seen);
  }
  return copy;
}
