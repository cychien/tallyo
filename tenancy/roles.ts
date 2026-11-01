/** D20. Ordered: each role can do everything the ones before it can. */
export const ROLES = ["viewer", "admin", "owner"] as const;
export type Role = (typeof ROLES)[number];

/** An API key acts with one of these; never owner, so billing and org deletion need a person. */
export const KEY_ROLES = ["viewer", "admin"] as const satisfies readonly Role[];
export type KeyRole = (typeof KEY_ROLES)[number];

export function atLeast(role: Role, minimum: Role): boolean {
  return ROLES.indexOf(role) >= ROLES.indexOf(minimum);
}
