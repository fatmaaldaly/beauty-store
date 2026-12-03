import { errorResponse } from "./errors";
import { newRequestId, REQUEST_ID_HEADER } from "./request-id";

// The route-handler wrapper (task 5.1, roadmap phase 5). Every API endpoint
// goes through it, so the checks every endpoint needs live in one place and
// in one order (api-contracts section 4). A route file only says what it
// needs and what it does:
//
//   export const GET = route({ group: "store", handler: async (ctx) => ... });
//
// Built in steps: B (this) gives each request an ID, wraps successes in the
// data envelope and turns anything thrown into the standard error. Steps C
// to E add the Origin and JSON checks, sessions, permissions and Zod
// validation before the handler runs.

// The four route groups under /api/v1 (D-121).
export type RouteGroup = "store" | "admin" | "integrations" | "health";

// Route params as Next.js passes them, e.g. { id: "42" } for /orders/[id].
export type RouteParams = Record<string, string | string[] | undefined>;

export type RouteContext = {
  request: Request;
  requestId: string;
  params: RouteParams;
};

export type RouteOptions<T> = {
  group: RouteGroup;
  // Returns the data for the `data` envelope, or a ready Response for the
  // rare endpoint that needs its own shape (health check, webhooks).
  handler: (ctx: RouteContext) => Promise<T | Response>;
};

// The second argument Next.js passes to a route handler.
type NextContext = { params: Promise<RouteParams> };

export function route<T>(options: RouteOptions<T>) {
  return async function handle(
    request: Request,
    nextContext: NextContext,
  ): Promise<Response> {
    const requestId = newRequestId();
    let response: Response;

    try {
      const params = await nextContext.params;
      const result = await options.handler({ request, requestId, params });
      response =
        result instanceof Response
          ? // A copy, because some responses (Response.redirect(), fetch())
            // have read-only headers and the request ID is added below.
            new Response(result.body, result)
          : Response.json(
              { data: result },
              // Safe default: API answers may hold personal data. An endpoint
              // that may be cached returns its own Response.
              { headers: { "Cache-Control": "no-store" } },
            );
    } catch (error) {
      response = errorResponse(error, requestId);
    }

    response.headers.set(REQUEST_ID_HEADER, requestId);
    return response;
  };
}
