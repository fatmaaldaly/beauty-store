import { AppError } from "@/platform/errors";
import { pingDatabase } from "@/platform/db";

// The health check's one rule (D-149): the database must answer within
// 2 seconds, otherwise SERVICE_UNAVAILABLE. The reason travels as the
// error's cause: logged and reported on the server, never in the response.
// Route handlers can't import the database client (D-155), so the health
// route asks this service.
export async function checkDatabase(): Promise<void> {
  try {
    await pingDatabase(2_000);
  } catch (cause) {
    throw new AppError("SERVICE_UNAVAILABLE", { cause });
  }
}
