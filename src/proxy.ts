import { NextResponse, type NextRequest } from "next/server";
import { addressesFromEnv, guard } from "@/platform/address-guard";
import { AppError, errorResponse } from "@/platform/errors";
import { newRequestId } from "@/platform/request-id";

// Runs before every request (except build assets, see `matcher`) and lets
// each address serve only its own part of the app (D-155). The rules are in
// src/platform/address-guard.ts. This is one layer: route handlers and pages
// still check sessions and permissions themselves (R-003).
export function proxy(request: NextRequest) {
  // Read on every request: a missing or equal value throws, which answers 500.
  const addresses = addressesFromEnv({
    STOREFRONT_URL: process.env.STOREFRONT_URL,
    DASHBOARD_URL: process.env.DASHBOARD_URL,
  });
  const { pathname } = request.nextUrl;
  const result = guard(request.headers.get("host"), pathname, addresses);

  if (result.action === "allow") return NextResponse.next();
  if (result.action === "redirect") {
    return NextResponse.redirect(new URL(result.to, request.url));
  }

  // API paths get the standard error format (D-123); pages get plain text.
  if (pathname.startsWith("/api/")) {
    return errorResponse(new AppError("NOT_FOUND"), newRequestId());
  }
  return new NextResponse("Not found", { status: 404 });
}

export const config = {
  // Build assets carry no data and are public anyway; everything else,
  // including public/ files and Server Function calls, goes through the guard.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
