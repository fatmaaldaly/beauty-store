// The named permissions (D-126, api-contracts section 4). Each admin
// endpoint declares exactly one; the dashboard uses the same names to hide
// what a role can't do. Which role holds which permission is phase 6's
// permission map (D-041), kept on the server.
export const PERMISSIONS = [
  "catalog.read",
  "catalog.write",
  "inventory.adjust",
  "orders.read",
  "orders.fulfil",
  "orders.cancel",
  "refunds.manage",
  "customers.read",
  "content.manage",
  "shipping.read",
  "shipping.write",
  "settings.manage",
  "analytics.read",
  "exports.create",
  "staff.manage",
  "audit.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
