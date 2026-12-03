import { describe, expect, it } from "vitest";
import { newRequestId } from "./request-id";

describe("newRequestId", () => {
  it("looks like req_ followed by 32 hex characters", () => {
    expect(newRequestId()).toMatch(/^req_[0-9a-f]{32}$/);
  });

  it("is different every time", () => {
    const ids = new Set(Array.from({ length: 1000 }, newRequestId));
    expect(ids.size).toBe(1000);
  });
});
