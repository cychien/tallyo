import { Link01Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { PageBanner } from "../../components/ui/page-banner.js";

/** Set by the auth server (auth.ts) when a sign-in linked Google to an account that already had a password. */
const LINKED_COOKIE = "tallyo_linked";

/** Read once per page load and kept until closed: the shell mounts more than once on the way into the app. */
let pending: boolean | undefined;

function linkedPending(): boolean {
  if (pending === undefined) {
    pending = document.cookie.split("; ").some((pair) => pair.startsWith(`${LINKED_COOKIE}=`));
    if (pending) document.cookie = `${LINKED_COOKIE}=; Max-Age=0; path=/`;
  }
  return pending;
}

/** For a link the app made itself (link-google.tsx), so the notice shows as it does after the server's. */
export function noteGoogleLinked(): void {
  pending = true;
}

/** Once, right after Google joined an existing account: what happened and what it means. */
export function LinkedNotice() {
  const [shown, setShown] = useState(linkedPending);
  if (!shown) return null;
  const close = () => {
    pending = false;
    setShown(false);
  };
  return <PageBanner tone="ok" icon={Link01Icon} title="已連結你的 Google 帳號，之後用 Google 或密碼都能登入" onClose={close} />;
}
