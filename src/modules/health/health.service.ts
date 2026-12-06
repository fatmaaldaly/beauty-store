import { pingDatabase } from "@/platform/db";

// The health check's one rule (D-149): the database must answer within
// 2 seconds. Route handlers can't import the database client (D-155), so the
// health route asks this service.
export async function isDatabaseUp(): Promise<boolean> {
  return pingDatabase(2_000);
}
