import { describe, expect, it } from "vitest";
import { addressesFromEnv, guard } from "./address-guard";

// T-AZ-05 (D-155): each address serves only its own part of the app.
const addresses = addressesFromEnv({
  STOREFRONT_URL: "https://shop.example.app",
  DASHBOARD_URL: "https://admin.example.app",
});
const STORE = "shop.example.app";
const ADMIN = "admin.example.app";

const allow = { action: "allow" };
const notFound = { action: "not-found" };

describe("storefront address", () => {
  it.each(["/", "/products/lipstick", "/api/v1/store/cart", "/api/v1/health"])(
    "allows %s",
    (path) => {
      expect(guard(STORE, path, addresses)).toEqual(allow);
    },
  );

  it.each([
    "/admin",
    "/admin/orders",
    "/api/v1/admin/orders",
    // Tricks that must not get past the prefix check.
    "/ADMIN",
    "/Admin/orders",
    "/%61dmin",
    "//admin",
    "/api//v1/admin/orders",
    "/api/v1/%61dmin/orders",
  ])("refuses %s", (path) => {
    expect(guard(STORE, path, addresses)).toEqual(notFound);
  });

  it("allows paths that only start with the same letters", () => {
    expect(guard(STORE, "/administrator", addresses)).toEqual(allow);
  });

  it("matches the host case-insensitively", () => {
    expect(guard("SHOP.example.app", "/", addresses)).toEqual(allow);
  });
});

describe("dashboard address", () => {
  it.each([
    "/admin",
    "/admin/orders/42",
    "/api/v1/admin/orders",
    "/api/v1/health",
  ])("allows %s", (path) => {
    expect(guard(ADMIN, path, addresses)).toEqual(allow);
  });

  it.each([
    "/products/lipstick",
    "/api/v1/store/cart",
    "/api/v1/webhooks/paymob",
    "/api/v1/jobs/daily",
    "/next.svg",
  ])("refuses %s", (path) => {
    expect(guard(ADMIN, path, addresses)).toEqual(notFound);
  });

  it("sends / to the dashboard home", () => {
    expect(guard(ADMIN, "/", addresses)).toEqual({
      action: "redirect",
      to: "/admin",
    });
  });
});

describe("any other address", () => {
  it.each([
    ["beauty-store-abc123.vercel.app", "/"],
    ["evil.example", "/admin"],
    ["shop.example.app.evil.example", "/"],
    [null, "/"],
  ])("refuses %s %s", (host, path) => {
    expect(guard(host, path, addresses)).toEqual(notFound);
  });
});

describe("malformed paths", () => {
  it("refuses a path that can't be decoded", () => {
    expect(guard(STORE, "/%E0%A4%A", addresses)).toEqual(notFound);
  });
});

describe("configuration", () => {
  it("throws when an address is missing", () => {
    expect(() =>
      addressesFromEnv({ STOREFRONT_URL: "https://shop.example.app" }),
    ).toThrow("DASHBOARD_URL is not set");
  });

  it("throws when both addresses are the same", () => {
    expect(() =>
      addressesFromEnv({
        STOREFRONT_URL: "https://shop.example.app",
        DASHBOARD_URL: "https://shop.example.app/admin",
      }),
    ).toThrow("must differ");
  });

  it("works with the local addresses", () => {
    const local = addressesFromEnv({
      STOREFRONT_URL: "http://localhost:3000",
      DASHBOARD_URL: "http://admin.localhost:3000",
    });
    expect(guard("localhost:3000", "/admin", local)).toEqual(notFound);
    expect(guard("admin.localhost:3000", "/admin", local)).toEqual(allow);
    expect(guard("127.0.0.1:3000", "/", local)).toEqual(notFound);
  });
});
