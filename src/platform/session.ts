import type { Permission } from "@/shared";

// Session lookups used by the route wrapper (task 5.1 step E).
//
// These are hooks only. Phase 6 fills them in: read the cookie, hash it,
// look the session up, check expiry and, for staff, idle time and account
// status (api-contracts section 4, rule 2). Until then nobody is signed in,
// so every customer and admin route answers 401: closed, never open.
//
// Each lookup reads only its own cookie: the customer cookie on the
// storefront address, the staff cookie on the dashboard address (D-073).

export type CustomerSession = {
  sessionId: string;
  customerId: string;
};

export type StaffSession = {
  sessionId: string;
  staffUserId: string;
  role: "ADMIN" | "STAFF";
  // What the staff member's role allows, from the permission map (D-041,
  // phase 6 task 4), so the route wrapper only checks membership.
  permissions: ReadonlySet<Permission>;
};

// Phase 6 task 1: the `__Host-customer_session` cookie (D-125).
export async function getCustomerSession(
  request: Request,
): Promise<CustomerSession | null> {
  void request;
  return null;
}

// Phase 6 task 3: the `__Host-staff_session` cookie (D-125), with the idle
// and absolute timeouts (AD-01).
export async function getStaffSession(
  request: Request,
): Promise<StaffSession | null> {
  void request;
  return null;
}
