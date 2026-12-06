// Runs once when a server instance starts, before it takes requests
// (Next.js instrumentation, task 5.4).

export async function register() {
  // Checks the environment (T-SY-04) and starts error reporting. Node.js
  // only: the proxy and all routes run on Node.js.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startServer } = await import("./instrumentation-node");
    startServer();
  }
}

// Errors the route wrapper never sees: a page or layout that throws while
// rendering. Logged and reported like the wrapper's 500s (BE-14, NFR-32).
// The request's headers are left out on purpose: they hold the cookies.
export async function onRequestError(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { logger } = await import("@/platform/logger");
  const { reportError } = await import("@/platform/error-reporter");

  logger.error(
    {
      err: error,
      method: request.method,
      // The route pattern (e.g. /orders/[id]), not the real path: a path or
      // query string can hold an order token.
      route: context.routePath,
      routeType: context.routeType,
    },
    "Request error",
  );
  reportError(error);
}
