/**
 * The org the UI acts in, remembered per browser. Every action call carries it as the
 * `x-tallyo-org` header (main.tsx); the server checks membership on each request.
 */
const KEY = "tallyo:org";

export function activeOrg(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setActiveOrg(orgId: string | null): void {
  try {
    if (orgId) localStorage.setItem(KEY, orgId);
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the header falls back to the server's choice (the only org)
  }
}
