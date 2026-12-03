// The response header that carries the ID, on successes and errors alike.
export const REQUEST_ID_HEADER = "X-Request-Id";

// A new ID for each request (NFR-32, BE-14). It goes into every error
// response and every log line, so a screenshot of an error leads to its log.
// Random, so it reveals nothing about traffic volume or timing.
export function newRequestId(): string {
  return `req_${crypto.randomUUID().replaceAll("-", "")}`;
}
