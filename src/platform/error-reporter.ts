import * as Sentry from "@sentry/node";
import { after } from "next/server";
import { scrub } from "./scrub";

// Error tracking with Sentry (D-087, BE-14, NFR-32), server side only:
// SENTRY_DSN is a server variable (architecture section 7). Turned on by
// src/instrumentation.ts when SENTRY_DSN is set; without it, reportError
// does nothing and errors are only logged.
//
// Personal data is scrubbed before anything leaves the server (TH-16): no
// user data or HTTP traffic collected, the request's cookies, headers and body removed,
// and every event and breadcrumb run through scrub().
//
// Task 6 puts this behind the ErrorReporter adapter interface with a fake.

let enabled = false;

export function initErrorReporting(dsn: string | undefined): void {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    // Collect nothing about the user or the HTTP traffic (Sentry 11's
    // replacement for sendDefaultPii).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    // Errors only: no performance tracing on the free plan.
    tracesSampleRate: 0,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrub(breadcrumb),
  });
  enabled = true;
}

export function reportError(
  error: unknown,
  context: { requestId?: string } = {},
): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    if (context.requestId) scope.setTag("requestId", context.requestId);
    Sentry.captureException(error);
  });
  flushSoon();
}

// A serverless function can be frozen right after the response is sent, so
// the event is sent with after(): Next.js keeps the function alive until it
// finishes. NFR-32: unhandled errors reach Sentry within a minute.
function flushSoon(): void {
  const flush = () => Sentry.flush(2_000).then(() => undefined);
  try {
    after(flush);
  } catch {
    // Outside a request (startup, scripts): send without waiting.
    void flush();
  }
}

// Exported for tests.
export function scrubEvent<E extends Sentry.ErrorEvent>(event: E): E {
  const copy = { ...event };
  if (copy.request) {
    const { cookies, headers, data, ...rest } = copy.request;
    void cookies;
    void headers;
    void data;
    copy.request = rest;
  }
  // Who was affected stays out of Sentry; the request ID leads to the logs.
  delete copy.user;
  return scrub(copy);
}
