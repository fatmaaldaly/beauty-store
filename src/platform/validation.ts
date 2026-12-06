import type { z } from "zod";
import type { ErrorDetail } from "@/shared";
import { AppError } from "./errors";

// Request validation for the route wrapper (task 5.1 step D, BE-04, D-123).
//
// Every body, query string and path parameter is checked against its shared
// Zod schema before the handler runs. Write request schemas with
// `z.strictObject(...)`: unknown fields must be rejected (PRD BE-04), so a
// client can't slip in a field such as `price` (R-002). `z.object(...)`
// would drop it silently instead.

// Checks a value against a schema and returns the parsed value (with Zod's
// coercions and defaults applied). Invalid input becomes VALIDATION_FAILED
// with one detail per problem, so a form can mark every field at once.
export function validate<S extends z.ZodType>(
  schema: S,
  value: unknown,
): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new AppError("VALIDATION_FAILED", {
      details: result.error.issues.map(toDetail),
    });
  }
  return result.data;
}

// One Zod issue as one item of the error's `details`.
// - path: "address.phone", "lines.0.quantity"; "" for the value as a whole
// - code: the Zod issue code in capitals ("too_small" → "TOO_SMALL"), or a
//   schema's own code for a custom check, given as
//   `.refine(check, { message: "...", params: { code: "INVALID_PHONE" } })`
// - message: the schema's message, written for the person filling the form
function toDetail(issue: z.core.$ZodIssue): ErrorDetail {
  const ownCode =
    issue.code === "custom" && typeof issue.params?.code === "string"
      ? issue.params.code
      : undefined;
  return {
    path: issue.path.map(String).join("."),
    code: ownCode ?? issue.code.toUpperCase(),
    message: issue.message,
  };
}

// Reads the JSON body. Unparseable JSON, including an empty body, is
// MALFORMED_REQUEST (D-156). The Content-Type was already checked by the
// Origin check for browser groups.
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError("MALFORMED_REQUEST");
  }
}

// The query string as a plain object for its schema. Values are always
// strings (use `z.coerce.number()` for numbers); a key that appears more than
// once (`?brand=a&brand=b`) becomes an array.
// Collected in a Map, not with `query[key] = ...`: a key named `__proto__`
// would otherwise change the object's prototype instead of adding a field.
// Object.fromEntries adds every key as a plain field, so the strict schema
// sees `__proto__` and rejects it as unknown.
export function queryObject(url: string): Record<string, string | string[]> {
  const query = new Map<string, string | string[]>();
  for (const [key, value] of new URL(url).searchParams) {
    const seen = query.get(key);
    if (seen === undefined) query.set(key, value);
    else if (Array.isArray(seen)) seen.push(value);
    else query.set(key, [seen, value]);
  }
  return Object.fromEntries(query);
}
