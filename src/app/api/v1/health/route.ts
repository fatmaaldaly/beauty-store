import { NextResponse } from "next/server";
import type { HealthResponse } from "@/shared";
import { pingDatabase } from "@/platform/db";
import { AppError } from "@/platform/errors";
import { route } from "@/platform/route";

// Always run on request: a health check answered from a build-time file is useless.
export const dynamic = "force-dynamic";

// The health check has its own body (api-contracts section 8), not the data
// envelope, so it returns a ready Response.
export const GET = route({
  group: "health",
  handler: async () => {
    if (!(await pingDatabase(2000))) {
      // No details on purpose (D-149).
      throw new AppError("SERVICE_UNAVAILABLE");
    }
    return NextResponse.json<HealthResponse>(
      { status: "ok", database: "ok" },
      { headers: { "Cache-Control": "no-store" } },
    );
  },
});
