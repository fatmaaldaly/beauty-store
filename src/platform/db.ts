import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";
import { createTransactions } from "./transaction";

// The database client (task 5.3). Only repositories import this file; pages
// and route handlers can't (ESLint, D-155), services use transaction().

// The client a repository query runs on: the normal client or a running
// transaction. Both have the same model methods.
export type DbClient = Prisma.TransactionClient;

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const adapter = new PrismaPg({
    // The pooled address (Supabase's transaction pooler, port 6543, D-083).
    connectionString,
    // Each serverless function instance has its own pool, and many can run
    // at once, so each one stays small (progress note 4.7).
    max: 5,
    // Wait at most 5 s for a connection, then fail instead of hanging.
    connectionTimeoutMillis: 5_000,
    // Close idle connections early; a frozen function shouldn't hold them.
    idleTimeoutMillis: 10_000,
  });
  return new PrismaClient({ adapter });
}

// `next dev` reloads modules on every save. Keeping the client on globalThis
// stops each reload from opening another connection pool.
const globalForDb = globalThis as unknown as { prisma?: PrismaClient };
const prisma = globalForDb.prisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForDb.prisma = prisma;

type TransactionOptions = {
  isolationLevel: Prisma.TransactionIsolationLevel;
  maxWait: number;
  timeout: number;
};

const transactions = createTransactions<
  PrismaClient,
  DbClient,
  TransactionOptions
>(prisma, {
  // PostgreSQL's default, chosen on purpose: row locks and compare-and-set
  // updates do the rest (database-design section 5).
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
  // How long to wait for a free connection to start the transaction.
  maxWait: 2_000,
  // The longest a transaction may run before Prisma rolls it back. Short,
  // because a transaction holding row locks makes other shoppers wait.
  timeout: 5_000,
});

// Repositories call this for every query, so they run inside the current
// transaction when there is one.
export function getDb(): DbClient {
  return transactions.getDb();
}

export const { transaction, inTransaction, assertNoTransaction } = transactions;

// Health check (D-149): true if the database answers within `timeoutMs`.
export async function pingDatabase(timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`timed out after ${timeoutMs} ms`)),
      timeoutMs,
    );
  });
  try {
    await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
    return true;
  } catch (error) {
    // Logged on the server only; the response never says why (D-149).
    console.error("Database ping failed:", error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
