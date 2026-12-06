import { AppError } from "./errors";
import type { RouteGroup } from "./route";

// The CSRF check (TH-03, D-076, D-121, D-156, T-AU-11).
//
// A forged request comes from another website that makes a signed-in
// browser send a request to us; the browser attaches our cookies. Two facts
// let us refuse it:
// 1. Browsers add an `Origin` header naming the site that sent a
//    data-changing request, and scripts can't change it.
// 2. Another site can only send JSON to us with our permission (a CORS
//    preflight we never grant); a plain HTML form can only send form data or
//    text.
// So a data-changing request must name our own address as its Origin and
// carry a JSON body. Anything else is refused before the handler runs.

// Requests that don't change data. Browsers don't send `Origin` on same-site
// GETs, so these can't be checked, and they must never change data.
// Everything else, including unknown methods, is checked (fail closed).
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function checkOrigin(request: Request, group: RouteGroup): void {
  // Method names are case-sensitive in HTTP; compare upper case so a
  // lower-case "post" can't pass as a safe method.
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;

  const expected = expectedOrigin(group);
  // Integration and health routes are called by servers, not browsers.
  // Webhooks and the daily job must prove themselves with a signature or
  // secret instead (BE-07, BE-12).
  if (expected === null) return;

  // Exact match: browsers send the origin as scheme://host[:port] in lower
  // case, with no path or trailing slash. A missing header fails too.
  if (request.headers.get("origin") !== expected) {
    throw new AppError("ORIGIN_NOT_ALLOWED");
  }

  if (!isJson(request.headers.get("content-type"))) {
    throw new AppError("ORIGIN_NOT_ALLOWED");
  }
}

// The one address allowed to send data-changing requests to this group, or
// null for groups that aren't called from a browser.
function expectedOrigin(group: RouteGroup): string | null {
  switch (group) {
    case "store":
      return originOf("STOREFRONT_URL");
    case "admin":
      return originOf("DASHBOARD_URL");
    case "integrations":
    case "health":
      return null;
  }
}

// Read on every request, like the address guard. A missing value throws a
// plain Error, which the route wrapper turns into a 500: fail closed.
function originOf(name: "STOREFRONT_URL" | "DASHBOARD_URL"): string {
  const url = process.env[name];
  if (!url) throw new Error(`${name} is not set`);
  return new URL(url).origin;
}

// "application/json", optionally with parameters such as "; charset=utf-8".
// Media types are case-insensitive.
function isJson(contentType: string | null): boolean {
  if (!contentType) return false;
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  return mediaType === "application/json";
}
