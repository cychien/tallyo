import { DEMO_ORG_ID, IN_DEMO } from "./demo.js";

/**
 * The org the UI acts in, remembered per browser. Every action call carries it as the
 * `x-tallyo-org` header (main.tsx); the server checks membership on each request.
 */
const KEY = "tallyo:org";

export function activeOrg(): string | null {
  if (IN_DEMO) return DEMO_ORG_ID;
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();

export function setActiveOrg(orgId: string | null): void {
  if (IN_DEMO) return;
  const before = activeOrg();
  try {
    if (orgId) localStorage.setItem(KEY, orgId);
    else localStorage.removeItem(KEY);
  } catch {
    // storage blocked: the header falls back to the server's choice (the only org)
  }
  if (activeOrg() !== before) for (const listener of [...listeners]) listener();
}

/**
 * The org as the scope sync connects in (`FrameworkProvider`'s `scope`): sync reconnects in the
 * new org whenever this browser picks another, here or in another tab.
 */
export const orgScope = {
  current: (): string | undefined => activeOrg() ?? undefined,
  subscribe(listener: () => void): () => void {
    const fromAnotherTab = (event: StorageEvent) => {
      if (event.key === KEY) listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", fromAnotherTab);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", fromAnotherTab);
    };
  },
};

/**
 * Whether the server refused the org this browser remembers: another account's, after a switch
 * of account, or one the user was removed from. The gate then forgets it and picks again.
 */
export function refusesStoredOrg(error: unknown, stored: string | null): boolean {
  return stored !== null && typeof error === "object" && error !== null && (error as { readonly code?: unknown }).code === "forbidden";
}

/**
 * A link from a notification carries `?org=` so it opens in the org it is about: adopt it before
 * the first request, and take it out of the address.
 */
export function adoptOrgFromUrl(): void {
  const url = new URL(window.location.href);
  const org = url.searchParams.get("org");
  if (!org) return;
  setActiveOrg(org);
  url.searchParams.delete("org");
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}
