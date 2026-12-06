import { ESLint } from "eslint";
import { beforeAll, describe, expect, it } from "vitest";

// Task 5.3: the ESLint layering rules (D-155, architecture "Dependency
// rules"). Lints small pieces of code as if they lived at a given path and
// checks which imports `no-restricted-imports` refuses. The files don't need
// to exist; only their path decides which rules apply.

let eslint: ESLint;

// Loading the config and parsers takes a few seconds the first time (more
// on a cold Windows machine), so it happens here, not in the first test.
beforeAll(async () => {
  eslint = new ESLint();
  await eslint.lintText("export {};\n", {
    filePath: "src/app/api/v1/warm-up/route.ts",
  });
}, 60_000);

async function restrictedImports(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.filter(
    (message) => message.ruleId === "no-restricted-imports",
  );
}

async function isRefused(filePath: string, source: string) {
  const code = `import { x } from "${source}";\nexport const y = x;\n`;
  return (await restrictedImports(filePath, code)).length > 0;
}

const ROUTE = "src/app/api/v1/store/orders/route.ts";
const PAGE = "src/app/(store)/products/page.tsx";

describe("pages and route handlers", () => {
  it.each([
    "@/platform/db",
    "../../../../../platform/db",
    "@/generated/prisma/client",
    "@prisma/client",
    "@prisma/adapter-pg",
    "pg",
    "@/modules/orders/order.repository",
    "../../../../../modules/orders/order.repository",
  ])("a route handler can't import %s", async (source) => {
    expect(await isRefused(ROUTE, source)).toBe(true);
  });

  it("a page can't import the database client either", async () => {
    expect(await isRefused(PAGE, "@/platform/db")).toBe(true);
  });

  it("the address guard can't import a repository", async () => {
    expect(
      await isRefused("src/proxy.ts", "@/modules/orders/order.repository"),
    ).toBe(true);
  });

  it("type-only imports are refused too", async () => {
    const messages = await restrictedImports(
      ROUTE,
      `import type { Order } from "@/generated/prisma/client";\nexport type O = Order;\n`,
    );
    expect(messages).toHaveLength(1);
  });

  it.each([
    "@/modules/orders/order.service",
    "@/platform/route",
    "@/platform/errors",
    "@/shared",
    "zod",
  ])("a route handler may import %s", async (source) => {
    expect(await isRefused(ROUTE, source)).toBe(false);
  });

  it("explains why", async () => {
    const [message] = await restrictedImports(
      ROUTE,
      `import { getDb } from "@/platform/db";\nexport const y = getDb;\n`,
    );
    expect(message.message).toContain("D-155");
  });
});

describe("src/shared", () => {
  it.each([
    "@/platform/db",
    "@/platform/errors",
    "@/modules/orders/order.service",
    "@prisma/client",
    "pg",
    "node:crypto",
  ])("can't import %s", async (source) => {
    expect(await isRefused("src/shared/orders.ts", source)).toBe(true);
  });

  it.each(["zod", "./money", "@/shared/money"])(
    "may import %s",
    async (source) => {
      expect(await isRefused("src/shared/orders.ts", source)).toBe(false);
    },
  );
});

describe("modules", () => {
  // `health` exists, so the config has a block for it.
  const SERVICE = "src/modules/health/health.service.ts";

  it("can't import another module's repository", async () => {
    expect(await isRefused(SERVICE, "@/modules/orders/order.repository")).toBe(
      true,
    );
    expect(await isRefused(SERVICE, "../orders/order.repository")).toBe(true);
  });

  it.each([
    "./health.repository",
    "@/modules/health/health.repository",
    "@/modules/orders/order.service",
    "@/platform/db",
  ])("may import %s", async (source) => {
    expect(await isRefused(SERVICE, source)).toBe(false);
  });
});

it("the real code base follows the rules", async () => {
  const results = await eslint.lintFiles([
    "src/app",
    "src/proxy.ts",
    "src/shared",
    "src/modules",
  ]);
  const broken = results.flatMap((result) =>
    result.messages
      .filter((message) => message.ruleId === "no-restricted-imports")
      .map((message) => `${result.filePath}: ${message.message}`),
  );
  expect(broken).toEqual([]);
});
