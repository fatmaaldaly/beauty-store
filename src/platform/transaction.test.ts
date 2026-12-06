import { describe, expect, it, vi } from "vitest";
import { AppError } from "./errors";
import { createTransactions } from "./transaction";

// Task 5.3: the transaction helper (database-design section 5). A fake
// client stands in for Prisma: it hands each transaction its own `tx`
// object and records whether the transaction committed or rolled back. The
// real database is exercised once the test harness exists (task 8).

type FakeTx = { id: number };

type TransactionFn = <T>(
  fn: (tx: FakeTx) => Promise<T>,
  options?: unknown,
) => Promise<T>;

function fakeClient() {
  let next = 0;
  const log: string[] = [];
  const run: TransactionFn = async (fn) => {
    const tx = { id: ++next };
    log.push(`begin ${tx.id}`);
    try {
      const result = await fn(tx);
      log.push(`commit ${tx.id}`);
      return result;
    } catch (error) {
      log.push(`rollback ${tx.id}`);
      throw error;
    }
  };
  // The spy records calls; the client exposes it with its generic type.
  const spy = vi.fn(run);
  const client = { name: "root", $transaction: spy as TransactionFn };
  return { client, spy, log };
}

const OPTIONS = {
  isolationLevel: "ReadCommitted",
  maxWait: 2000,
  timeout: 5000,
};

function setup() {
  const { client, spy, log } = fakeClient();
  const t = createTransactions<typeof client, FakeTx, typeof OPTIONS>(
    client,
    OPTIONS,
  );
  return { client, spy, log, ...t };
}

describe("getDb", () => {
  it("is the normal client outside a transaction", () => {
    const { client, getDb } = setup();
    expect(getDb()).toBe(client);
  });

  it("is the transaction's client inside one, also after awaits", async () => {
    const { client, getDb, transaction } = setup();
    const seen: unknown[] = [];

    await transaction(async () => {
      seen.push(getDb());
      await new Promise((resolve) => setTimeout(resolve, 1));
      seen.push(getDb());
    });

    expect(seen[0]).toEqual({ id: 1 });
    expect(seen[1]).toBe(seen[0]);
    expect(getDb()).toBe(client); // and back to normal afterwards
  });

  // The real reason for AsyncLocalStorage: one service calling another.
  it("reaches code in other functions without passing the transaction", async () => {
    const { getDb, transaction } = setup();
    const deductStock = async () => getDb(); // e.g. inventory repository
    const createOrder = async () => getDb(); // e.g. order repository

    const [stockDb, orderDb] = await transaction(async () => [
      await deductStock(),
      await createOrder(),
    ]);

    expect(stockDb).toEqual({ id: 1 });
    expect(orderDb).toBe(stockDb);
  });

  it("keeps concurrent requests' transactions apart", async () => {
    const { getDb, transaction } = setup();
    const slow = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const [a, b] = await Promise.all([
      transaction(async () => {
        const first = getDb();
        await slow(5);
        return [first, getDb()];
      }),
      transaction(async () => {
        const first = getDb();
        await slow(1);
        return [first, getDb()];
      }),
    ]);

    expect(a[0]).toBe(a[1]);
    expect(b[0]).toBe(b[1]);
    expect(a[0]).not.toBe(b[0]);
  });
});

describe("transaction", () => {
  it("commits and returns the work's result", async () => {
    const { log, transaction } = setup();
    const result = await transaction(async () => "order-1");
    expect(result).toBe("order-1");
    expect(log).toEqual(["begin 1", "commit 1"]);
  });

  it("passes the options: read committed, maxWait, timeout", async () => {
    const { spy, transaction } = setup();
    await transaction(async () => 1);
    expect(spy).toHaveBeenCalledWith(expect.any(Function), OPTIONS);
  });

  it("rolls back and rethrows the same error, so an AppError still maps", async () => {
    const { log, transaction } = setup();
    const error = new AppError("OUT_OF_STOCK");

    await expect(
      transaction(async () => {
        throw error;
      }),
    ).rejects.toBe(error);
    expect(log).toEqual(["begin 1", "rollback 1"]);
  });

  it("a nested transaction joins the outer one", async () => {
    const { spy, getDb, log, transaction } = setup();

    await transaction(async () => {
      const outer = getDb();
      await transaction(async () => {
        expect(getDb()).toBe(outer);
      });
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(log).toEqual(["begin 1", "commit 1"]);
  });

  it("an error in a nested transaction rolls back the whole thing", async () => {
    const { log, transaction } = setup();

    await expect(
      transaction(async () => {
        await transaction(async () => {
          throw new Error("stock check failed");
        });
      }),
    ).rejects.toThrow("stock check failed");
    expect(log).toEqual(["begin 1", "rollback 1"]);
  });
});

describe("inTransaction and assertNoTransaction", () => {
  it("know whether a transaction is running", async () => {
    const { inTransaction, transaction } = setup();
    expect(inTransaction()).toBe(false);
    await transaction(async () => {
      expect(inTransaction()).toBe(true);
    });
    expect(inTransaction()).toBe(false);
  });

  it("refuse external calls inside a transaction", async () => {
    const { assertNoTransaction, transaction } = setup();

    expect(() => assertNoTransaction("Payment provider")).not.toThrow();
    await expect(
      transaction(async () => assertNoTransaction("Payment provider")),
    ).rejects.toThrow(
      "Payment provider must not be called inside a database transaction",
    );
  });
});
