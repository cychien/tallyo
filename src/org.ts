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

/**
 * Whether the server refused the org this browser remembers: another account's, after a switch
 * of account, or one the user was removed from. The gate then forgets it and picks again.
 */
export function refusesStoredOrg(error: unknown, stored: string | null): boolean {
  return stored !== null && typeof error === "object" && error !== null && (error as { readonly code?: unknown }).code === "forbidden";
}
