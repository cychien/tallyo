import { useSession } from "@parlor/client/react";
import { Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const SIGN_IN_PATH = "/sign-in";

/** Pages a signed-out visitor may open: signing in, signing up, an invitation link, and the legal documents. */
const PUBLIC = [/^\/sign-in$/, /^\/sign-up$/, /^\/forgot-password$/, /^\/reset-password$/, /^\/invite\//, /^\/privacy$/, /^\/terms$/];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC.some((pattern) => pattern.test(pathname));
}

/** Wraps the root: public pages render bare, everything else needs a session. */
export function withSignIn(Layout: () => ReactNode): () => ReactNode {
  return function SignedIn() {
    const session = useSession();
    // The rendered page, not one still loading: switching branches mid-navigation would remount the page on screen.
    const { pathname, href } = useRouterState({ select: (state) => state.resolvedLocation ?? state.location });
    if (isPublicPath(pathname)) return <Outlet />;
    if (session.status === "loading") return null;
    if (session.status === "signed-out") return <Navigate to={SIGN_IN_PATH} search={pathname === "/" ? {} : { next: href }} replace />;
    return <Layout />;
  };
}
