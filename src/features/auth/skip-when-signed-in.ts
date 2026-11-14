import type { SessionSnapshot } from "@parlor/client";
import { type ParsedLocation, redirect } from "@tanstack/react-router";

import { auth } from "../../auth/client.js";
import { type AuthSearch, resumesAuthorization, safeNext } from "./flow.js";

/** An unreachable server keeps the session loading; past this the form renders and redirects on its own later. */
const SESSION_WAIT_MS = 3000;

/**
 * A `beforeLoad` that sends a visitor who is already signed in, as from the website's 登入, straight to
 * `next` before the page renders. Only on entering: the sign-in this page performs leads on through useEnterApp.
 */
export async function skipWhenSignedIn({
  cause,
  location,
  search,
}: {
  readonly cause: string;
  readonly location: ParsedLocation;
  readonly search: AuthSearch;
}): Promise<void> {
  if (cause !== "enter" || resumesAuthorization(location.searchStr)) return;
  if ((await settledSession()).status === "signed-in") throw redirect({ href: safeNext(search.next), replace: true });
}

function settledSession(): Promise<SessionSnapshot> {
  return new Promise((resolve) => {
    const settle = () => {
      const session = auth.current();
      if (session.status === "loading") return;
      finish(session);
    };
    const timeout = setTimeout(() => finish(auth.current()), SESSION_WAIT_MS);
    const stop = auth.subscribe(settle);
    function finish(session: SessionSnapshot) {
      clearTimeout(timeout);
      stop();
      resolve(session);
    }
    settle();
  });
}
