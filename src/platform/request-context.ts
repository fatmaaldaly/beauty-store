import { AsyncLocalStorage } from "node:async_hooks";

// What belongs to the request being handled, available to any code that
// runs for it without being passed along (like the running transaction in
// transaction.ts). The route wrapper starts it; the logger reads the request
// ID from it, so every log line of a request carries the same ID (NFR-32).

type RequestContext = { requestId: string };

const current = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(
  context: RequestContext,
  work: () => Promise<T>,
): Promise<T> {
  return current.run(context, work);
}

export function currentRequestId(): string | undefined {
  return current.getStore()?.requestId;
}
