/**
 * The org the UI acts in, remembered per browser. Every action call carries it as the
 * `x-tallyo-org` header (main.tsx); the server checks membership on each request.
 */
const KEY = "tallyo:org";

export function activeOrg(): string | null {
  return localStorage.getItem(KEY);
}

export function setActiveOrg(orgId: string): void {
  localStorage.setItem(KEY, orgId);
}
