// Staff roles. ADMIN runs the store; SUPER_ADMIN can also manage customers,
// roles and account blocking. Kept separate from auth.js and authCheck.js so
// both can import it without an auth.js <-> authCheck.js import cycle.
export const STAFF_ROLES = ["ADMIN", "SUPER_ADMIN"];
