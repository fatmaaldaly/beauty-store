import { errorResponse } from "./errors";
import { checkOrigin } from "./origin-check";
import { newRequestId, REQUEST_ID_HEADER } from "./request-id";

// The route-handler wrapper (task 5.1, roadmap phase 5). Every API endpoint
// goes through it, so the checks every endpoint needs live in one place and
// in one order (api-contracts section 4). A route file only says what it
// needs and what it does:
//
//   export const GET = route({ group: "store", handler: async (ctx) => ... });
//
// Order of work for each request:
// 1. a request ID (step B)
// 2. the Origin and JSON check for data-changing requests (step C)
// 3. sessions and permissions (step E), Zod validation (step D)
// 4. the handler; its result goes into the data envelope (step B)
// Anything thrown on the way becomes the standard error response.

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
      // First, before anything else reads the request (T-AU-11).
      checkOrigin(request, options.group);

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
