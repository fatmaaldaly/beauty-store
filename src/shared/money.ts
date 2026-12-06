import { z } from "zod";

// Money in the API: a decimal string with exactly two places and the
// currency, e.g. { "amount": "350.00", "currency": "EGP" } (D-104). A string,
// because JSON numbers are floating point in JavaScript. Up to 10 digits
// before the point, matching numeric(12,2) in the database. Never negative
// for now; widen it if an endpoint ever needs a negative amount.
export const Money = z.strictObject({
  amount: z.string().regex(/^\d{1,10}\.\d{2}$/),
  currency: z.literal("EGP"),
});
export type Money = z.infer<typeof Money>;
