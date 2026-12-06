import type { z } from "zod";
import { errorResponse } from "./errors";
import { checkOrigin } from "./origin-check";
import { newRequestId, REQUEST_ID_HEADER } from "./request-id";
import { queryObject, readJsonBody, validate } from "./validation";

// The route-handler wrapper (task 5.1, roadmap phase 5). Every API endpoint
// goes through it, so the checks every endpoint needs live in one place and
// in one order (api-contracts section 4). A route file only says what it
// needs and what it does:
//
//   export const POST = route({
//     group: "store",
//     body: AddToCartRequest, // a z.strictObject from src/shared
//     handler: async ({ body }) => cartService.add(body),
//   });
//
// Order of work for each request:
// 1. a request ID (step B)
// 2. the Origin and JSON check for data-changing requests (step C)
// 3. sessions and permissions (step E)
// 4. Zod validation of params, query and body (step D); after the session
//    and permission checks, so a caller who isn't allowed in gets 401 or 403
//    and never learns what an endpoint expects
// 5. the handler; its result goes into the data envelope (step B)
// Anything thrown on the way becomes the standard error response.

// The four route groups under /api/v1 (D-121).
export type RouteGroup = "store" | "admin" | "integrations" | "health";

// Route params as Next.js passes them, e.g. { id: "42" } for /orders/[id].
export type RouteParams = Record<string, string | string[] | undefined>;

// What a schema produces, or `Otherwise` when the route gave no schema.
type Parsed<S, Otherwise> = S extends z.ZodType ? z.output<S> : Otherwise;

export type RouteContext<
  Body = undefined,
  Query = undefined,
  Params = RouteParams,
> = {
  request: Request;
  requestId: string;
  // Validated path params; the raw ones when the route has no params schema.
  params: Params;
  // Validated query string; undefined when the route has no query schema.
  query: Query;
  // Validated JSON body; undefined (and never read) without a body schema.
  body: Body;
};

export type RouteOptions<
  T,
  B extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  P extends z.ZodType | undefined = undefined,
> = {
  group: RouteGroup;
  body?: B;
  query?: Q;
  params?: P;
  // Returns the data for the `data` envelope, or a ready Response for the
  // rare endpoint that needs its own shape (health check, webhooks).
  handler: (
    ctx: RouteContext<
      Parsed<B, undefined>,
      Parsed<Q, undefined>,
      Parsed<P, RouteParams>
    >,
  ) => Promise<T | Response>;
};

// The second argument Next.js passes to a route handler.
type NextContext = { params: Promise<RouteParams> };

export function route<
  T,
  B extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  P extends z.ZodType | undefined = undefined,
>(options: RouteOptions<T, B, Q, P>) {
  return async function handle(
    request: Request,
    nextContext: NextContext,
  ): Promise<Response> {
    const requestId = newRequestId();
    let response: Response;

    try {
      // First, before anything else reads the request (T-AU-11).
      checkOrigin(request, options.group);

      // Step E (session and permission hooks) goes here.

      // Each part is checked in turn; the first invalid part is reported.
      const rawParams = await nextContext.params;
      const params = options.params
        ? validate(options.params, rawParams)
        : rawParams;
      const query = options.query
        ? validate(options.query, queryObject(request.url))
        : undefined;
      const body = options.body
        ? validate(options.body, await readJsonBody(request))
        : undefined;

      const result = await options.handler({
        request,
        requestId,
        params,
        query,
        body,
      } as RouteContext<
        Parsed<B, undefined>,
        Parsed<Q, undefined>,
        Parsed<P, RouteParams>
      >);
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
