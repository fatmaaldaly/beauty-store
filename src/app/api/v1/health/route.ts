import { NextResponse } from "next/server";
import type { HealthResponse } from "@/shared";
import { pingDatabase } from "@/platform/db";
import { AppError, errorResponse } from "@/platform/errors";
import { newRequestId } from "@/platform/request-id";

// Always run on request: a health check answered from a build-time file is useless.
export const dynamic = "force-dynamic";

// Moves onto the route wrapper in task 5.1 step F.
export async function GET() {
  if (!(await pingDatabase(2000))) {
    // No details on purpose (D-149).
    return errorResponse(new AppError("SERVICE_UNAVAILABLE"), newRequestId());
  }
  return NextResponse.json<HealthResponse>(
    { status: "ok", database: "ok" },
    { headers: { "Cache-Control": "no-store" } },
  );
}
