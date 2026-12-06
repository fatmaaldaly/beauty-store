import type { z } from "zod";
import type { Permission } from "@/shared";
import { AppError, errorResponse } from "./errors";
import { checkOrigin } from "./origin-check";
import { runWithRequestContext } from "./request-context";
import { newRequestId, REQUEST_ID_HEADER } from "./request-id";
import {
  getCustomerSession,
  getStaffSession,
  type CustomerSession,
  type StaffSession,
} from "./session";
import { queryObject, readJsonBody, validate } from "./validation";

// The route-handler wrapper (task 5.1, roadmap phase 5). Every API endpoint
// goes through it, so the checks every endpoint needs live in one place and
// in one order (api-contracts section 4). A route file only says what it
// needs and what it does:
//
//   export const POST = route({
//     group: "store",
//     access: "customer",
//     body: AddToCartRequest, // a z.strictObject from src/shared
//     handler: async ({ body, customer }) => cartService.add(customer, body),
//   });
//
// Order of work for each request:
// 1. a request ID (step B)
// 2. the Origin and JSON check for data-changing requests (step C)
// 3. sessions and permissions (step E): every store route declares its
//    `access` and every admin route its `permission`; leaving it out doesn't
//    compile (fail closed, D-126)
// 4. Zod validation of params, query and body (step D); after the session
//    and permission checks, so a caller who isn't allowed in gets 401 or 403
//    and never learns what an endpoint expects
// 5. the handler; its result goes into the data envelope (step B)
// Anything thrown on the way becomes the standard error response.

// The four route groups under /api/v1 (D-121).
export type RouteGroup = "store" | "admin" | "integrations" | "health";

// Route params as Next.js passes them, e.g. { id: "42" } for /orders/[id].
export type RouteParams = Record<string, string | string[] | undefined>;

// Who may call a route (api-contracts section 4).
// - store: "public" (anyone, no session lookup), "customer" (signed-in
//   customer, else 401), "customer-if-signed-in" (anyone; the handler gets
//   the customer when there is one, e.g. place order)
// - admin: one named permission (D-126), or "any-staff" for what every
//   signed-in staff member may do (own password, navigation counters)
// - integrations and health: called by servers, no session; webhooks and
//   the daily job check a signature or secret instead (phase 9)
export type StoreAccess = "public" | "customer" | "customer-if-signed-in";
export type RouteAccess =
  | { group: "store"; access: StoreAccess }
  | { group: "admin"; permission: Permission | "any-staff" }
  | { group: "integrations" | "health" };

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

// What every route may give besides its access: schemas and the handler.
// `Sessions` is what the handler gets on top of the request context.
type RouteParts<T, B, Q, P, Sessions> = {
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
    > &
      Sessions,
  ) => Promise<T | Response>;
};

// One member per kind of access. TypeScript picks the member from `group`
// and `access`, so a handler only sees the sessions its route declared:
// `ctx.customer` exists only on customer routes, `ctx.staff` only on admin
// routes. A route without its access or permission matches no member and
// doesn't compile.
export type RouteOptions<
  T,
  B extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  P extends z.ZodType | undefined = undefined,
> =
  | ({ group: "store"; access: "public" } & RouteParts<T, B, Q, P, NoSessions>)
  | ({ group: "store"; access: "customer" } & RouteParts<
      T,
      B,
      Q,
      P,
      { customer: CustomerSession }
    >)
  | ({ group: "store"; access: "customer-if-signed-in" } & RouteParts<
      T,
      B,
      Q,
      P,
      { customer: CustomerSession | null }
    >)
  | ({ group: "admin"; permission: Permission | "any-staff" } & RouteParts<
      T,
      B,
      Q,
      P,
      { staff: StaffSession }
    >)
  | ({ group: "integrations" | "health" } & RouteParts<T, B, Q, P, NoSessions>);

type NoSessions = Record<never, never>;

// The second argument Next.js passes to a route handler.
type NextContext = { params: Promise<RouteParams> };

export function route<
  T,
  B extends z.ZodType | undefined = undefined,
  Q extends z.ZodType | undefined = undefined,
  P extends z.ZodType | undefined = undefined,
>(options: RouteOptions<T, B, Q, P>) {
  async function handle(
    request: Request,
    nextContext: NextContext,
  ): Promise<Response> {
    const requestId = newRequestId();
    // Everything below, including services and repositories, can find the
    // request ID (the logger adds it to every line).
    return runWithRequestContext({ requestId }, async () => {
      let response: Response;

      try {
        // First, before anything else reads the request (T-AU-11).
        checkOrigin(request, options.group);

        // Sessions and permissions, before validation (step E).
        const sessions = await checkAccess(request, options);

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

        // Each member's handler takes its own context; checkAccess has just
        // produced the sessions that match the route's declared access.
        const handler = options.handler as (
          ctx: unknown,
        ) => Promise<T | Response>;
        const result = await handler({
          request,
          requestId,
          params,
          query,
          body,
          ...sessions,
        });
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
    });
  }

  // What the route declared, readable from outside, so the generated
  // authorization tests (T-AZ-01, phase 6) can list every route's
  // permission.
  return Object.assign(handle, { access: accessOf(options) });
}

// Resolves the sessions a route needs and refuses callers who aren't
// allowed in: 401 UNAUTHENTICATED without a session, 403 FORBIDDEN for a
// staff member whose role lacks the route's permission (R-003).
async function checkAccess(
  request: Request,
  access: RouteAccess,
): Promise<{ customer?: CustomerSession | null; staff?: StaffSession }> {
  switch (access.group) {
    case "store": {
      if (access.access === "public") return {};
      const customer = await getCustomerSession(request);
      if (!customer && access.access === "customer") {
        throw new AppError("UNAUTHENTICATED");
      }
      return { customer };
    }
    case "admin": {
      const staff = await getStaffSession(request);
      if (!staff) throw new AppError("UNAUTHENTICATED");
      if (
        access.permission !== "any-staff" &&
        !staff.permissions.has(access.permission)
      ) {
        throw new AppError("FORBIDDEN");
      }
      return { staff };
    }
    case "integrations":
    case "health":
      return {};
  }
}

// Only the access fields, not the handler or schemas.
function accessOf(options: RouteAccess): RouteAccess {
  switch (options.group) {
    case "store":
      return { group: "store", access: options.access };
    case "admin":
      return { group: "admin", permission: options.permission };
    case "integrations":
    case "health":
      return { group: options.group };
  }
}
