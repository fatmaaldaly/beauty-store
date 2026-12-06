import pino, { type DestinationStream, type Logger } from "pino";
import { currentRequestId } from "./request-context";
import { scrub, scrubString } from "./scrub";

// Structured JSON logs (D-096, BE-14). One line per event, for example:
//
//   {"level":"error","time":"2026-12-06T10:00:00.000Z","requestId":"req_…",
//    "code":"PAYMENT_PROVIDER_ERROR","err":{…},"msg":"Server error"}
//
// - The request ID is added by itself while a request is being handled.
// - Everything is scrubbed first (scrub.ts): sensitive fields and personal
//   data never reach the logs (T-SY-06).
// - Written to stdout; Vercel keeps the logs (NFR-30: 30 days is checked in
//   the configuration review).
// - Silent under Vitest, so test output stays readable; tests that care
//   about a log line spy on `logger` or create their own.
//
// Usage: logger.info({ orderId }, "Order placed");
//        logger.error({ err: error }, "Webhook failed");

export function createLogger(destination?: DestinationStream): Logger {
  const options: pino.LoggerOptions = {
    level: process.env.NODE_ENV === "test" && !destination ? "silent" : "info",
    // No pid or hostname: they mean nothing on serverless functions.
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
      // Runs on each line's fields, after pino turned `err` into an object.
      log: (fields) => scrub(fields),
    },
    // The request ID, unless the line already names one (errorResponse
    // passes it in for errors raised outside the route wrapper).
    mixin: (fields) => {
      const requestId = currentRequestId();
      return requestId && !("requestId" in fields) ? { requestId } : {};
    },
    hooks: {
      // The message text is scrubbed too.
      logMethod(args, method) {
        const scrubbed = args.map((arg) =>
          typeof arg === "string" ? scrubString(arg) : arg,
        ) as typeof args;
        return method.apply(this, scrubbed);
      },
    },
  };
  return destination ? pino(options, destination) : pino(options);
}

export const logger = createLogger();
