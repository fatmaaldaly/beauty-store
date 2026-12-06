import { AsyncLocalStorage } from "node:async_hooks";

// The transaction helper (task 5.3, database-design section 5).
//
// Services run their database work in one transaction like this:
//
//   await transaction(async () => {
//     await inventoryService.deductStock(lines); // locks the variant rows
//     await orderRepository.create(order);
//   });
//
// Repositories never receive the transaction as an argument: they call
// getDb(), which returns the transaction's client while one is running and
// the normal client otherwise. Node's AsyncLocalStorage remembers the running
// transaction for everything awaited inside the callback, and keeps
// concurrent requests apart. That matters because modules only call each
// other's services (architecture, dependency rules): `orders` asks
// `inventory.service` to deduct stock, and that work must land in the same
// transaction without every service passing a `tx` around.
//
// Written against a minimal client shape so it can be tested with a fake;
// db.ts plugs in the real Prisma client.

type TransactionCapable<Tx, Options> = {
  $transaction<T>(fn: (tx: Tx) => Promise<T>, options?: Options): Promise<T>;
};

export function createTransactions<
  Client extends TransactionCapable<Tx, Options>,
  Tx,
  Options,
>(client: Client, options: Options) {
  const current = new AsyncLocalStorage<Tx>();

  return {
    // The client every repository query uses: the running transaction's,
    // or the normal one outside a transaction.
    getDb(): Client | Tx {
      return current.getStore() ?? client;
    },

    // Runs `work` in one database transaction: all of it is saved, or
    // nothing is. Whatever `work` throws rolls the transaction back and is
    // thrown again unchanged, so an AppError still reaches the route wrapper.
    // Called inside another transaction, `work` simply joins it: the outer
    // transaction decides, so a service that uses transaction() can be
    // called from another one.
    async transaction<T>(work: () => Promise<T>): Promise<T> {
      if (current.getStore() !== undefined) return work();
      return client.$transaction((tx) => current.run(tx, work), options);
    },

    inTransaction(): boolean {
      return current.getStore() !== undefined;
    },

    // For adapters (payment provider, email): external calls never happen
    // inside a transaction, because a slow network call would hold row
    // locks and block other shoppers (database-design section 5.1). Throws
    // a plain Error: this is a bug in our code, so it becomes a 500.
    assertNoTransaction(what: string): void {
      if (current.getStore() !== undefined) {
        throw new Error(
          `${what} must not be called inside a database transaction`,
        );
      }
    },
  };
}
