import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/platform/errors";
import { checkDatabase } from "./health.service";

// D-149: the health check answers SERVICE_UNAVAILABLE when the database
// doesn't answer in 2 seconds; the reason is kept as the cause for the logs.

const db = vi.hoisted(() => ({ pingDatabase: vi.fn() }));
vi.mock("@/platform/db", () => db);

describe("checkDatabase", () => {
  it("passes when the database answers within 2 seconds", async () => {
    db.pingDatabase.mockResolvedValue(undefined);
    await expect(checkDatabase()).resolves.toBeUndefined();
    expect(db.pingDatabase).toHaveBeenCalledWith(2000);
  });

  it("throws SERVICE_UNAVAILABLE with the reason as its cause", async () => {
    const reason = new Error("Can't reach database server at 127.0.0.1:54322");
    db.pingDatabase.mockRejectedValue(reason);

    const error = await checkDatabase().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe("SERVICE_UNAVAILABLE");
    expect((error as AppError).cause).toBe(reason);
    // The response's message never says why (D-149).
    expect((error as AppError).message).not.toContain("54322");
  });
});
