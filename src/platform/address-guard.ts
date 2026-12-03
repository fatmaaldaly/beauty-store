// Address guard (D-155, TH-04, T-AZ-05).
//
// The storefront and the dashboard are one app served on two addresses. This
// decides, for every request, whether the address it arrived on may serve the
// path it asks for. Keeping the dashboard on its own address keeps the staff
// session cookie away from storefront pages (D-072, D-125).
//
// It fails closed: an unknown address, an unreadable path or a path on the
// wrong address all get 404.

export type Addresses = {
  storefrontHost: string;
  dashboardHost: string;
};

export type GuardResult =
  | { action: "allow" }
  | { action: "not-found" }
  | { action: "redirect"; to: string };

const ALLOW: GuardResult = { action: "allow" };
const NOT_FOUND: GuardResult = { action: "not-found" };

const DASHBOARD_HOME = "/admin";
const DASHBOARD_PATHS = ["/admin", "/api/v1/admin"];
const HEALTH_PATH = "/api/v1/health";

// Reads both addresses from the environment. Throws if either is missing or
// they are the same, so a misconfigured deployment fails instead of mixing
// the two (the proxy then answers 500).
export function addressesFromEnv(env: {
  STOREFRONT_URL?: string;
  DASHBOARD_URL?: string;
}): Addresses {
  const storefrontHost = hostOf(env.STOREFRONT_URL, "STOREFRONT_URL");
  const dashboardHost = hostOf(env.DASHBOARD_URL, "DASHBOARD_URL");
  if (storefrontHost === dashboardHost) {
    throw new Error("STOREFRONT_URL and DASHBOARD_URL must differ");
  }
  return { storefrontHost, dashboardHost };
}

function hostOf(url: string | undefined, name: string): string {
  if (!url) throw new Error(`${name} is not set`);
  // `host` includes the port, so localhost:3000 and admin.localhost:3000 differ.
  return new URL(url).host.toLowerCase();
}

// "/admin" matches "/admin" and "/admin/orders", not "/administrator".
function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

// Decodes %xx and collapses repeated slashes, so "/%61dmin" or "//admin"
// can't slip past the prefix checks. Lowercase, because the check must not
// depend on how the router treats case. Returns null for a malformed path.
function normalize(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  return decoded.replace(/\/{2,}/g, "/").toLowerCase();
}

export function guard(
  host: string | null,
  pathname: string,
  addresses: Addresses,
): GuardResult {
  const path = normalize(pathname);
  if (path === null) return NOT_FOUND;

  const isDashboardPath = DASHBOARD_PATHS.some((prefix) =>
    isUnder(path, prefix),
  );
  const requestHost = host?.toLowerCase();

  if (requestHost === addresses.storefrontHost) {
    // Everything except the dashboard and the admin API.
    return isDashboardPath ? NOT_FOUND : ALLOW;
  }

  if (requestHost === addresses.dashboardHost) {
    if (path === "/") return { action: "redirect", to: DASHBOARD_HOME };
    // Only the dashboard, the admin API and the health check.
    return isDashboardPath || path === HEALTH_PATH ? ALLOW : NOT_FOUND;
  }

  // Any other address, including Vercel's per-deployment URLs.
  return NOT_FOUND;
}
