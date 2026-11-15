import { useSession } from "@parlor/client/react";
import { useEffect, useRef } from "react";

import type { Tallyo } from "../../script/src/api.js";
import { isPublicPath } from "../auth/sign-in-gate.js";

/**
 * Tallyo tracks itself on the website's site (`SELF_TRACKING_*` in parlor.config.ts), with the
 * website and the app as one site's domains: a visit that goes from the website to sign-up stays
 * one visit, and the server's `sign_up` (self-tracking.ts) lands in it. Only the public pages (sign-up,
 * sign-in and the like) count as pageviews: the dashboard's own pages would only add events. Production
 * builds only, unless a development run names a site.
 */
const SITE = import.meta.env.VITE_SELF_TRACKING_SITE as string;
const SCRIPT = import.meta.env.VITE_SELF_TRACKING_SCRIPT as string;
const DOMAINS = import.meta.env.VITE_SELF_TRACKING_DOMAINS as string;
const ENABLED = SITE !== "" && (import.meta.env.PROD || import.meta.env.VITE_SELF_TRACKING_IN_DEV === "true");

let tracker: Promise<Tallyo | undefined> | undefined;

/** Loads t.js once, without holding up the app; resolves undefined when tracking is off or blocked. */
export function startTracking(): Promise<Tallyo | undefined> {
  tracker ??= ENABLED
    ? new Promise((resolve) => {
        const script = document.createElement("script");
        script.src = SCRIPT;
        script.async = true;
        script.dataset.site = SITE;
        script.dataset.domains = DOMAINS;
        script.dataset.auto = "false";
        script.onload = () => resolve((window as { tallyo?: Tallyo }).tallyo);
        script.onerror = () => resolve(undefined);
        document.head.appendChild(script);
      })
    : Promise.resolve(undefined);
  return tracker;
}

interface ResolvingRouter {
  subscribe(event: "onResolved", listener: (event: { readonly toLocation: { readonly pathname: string; readonly href: string } }) => void): () => void;
}

/** A pageview for each public page the router settles on. */
export function trackPublicPages(router: ResolvingRouter): void {
  if (!ENABLED) return;
  let last: string | undefined;
  router.subscribe("onResolved", ({ toLocation }) => {
    if (!isPublicPath(toLocation.pathname) || toLocation.href === last) return;
    last = toLocation.href;
    void startTracking().then((tallyo) => tallyo?.pageview());
  });
}

/** The signed-in person is the visitor; signing out starts a new one, so the next person on this browser is not merged. */
export function useTrackedPerson(): void {
  const session = useSession();
  const userId = session.status === "signed-in" ? session.user.id : session.status === "signed-out" ? null : undefined;
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (userId === undefined) return;
    const was = previous.current;
    previous.current = userId;
    void startTracking().then((tallyo) => {
      if (userId !== null) tallyo?.identify(userId);
      else if (was) tallyo?.reset();
    });
  }, [userId]);
}

export function TrackedPerson(): null {
  useTrackedPerson();
  return null;
}
