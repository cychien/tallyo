import { Link01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useState } from "react";

import { PageBanner } from "../../components/ui/page-banner.js";

/** Set by the auth server (auth.ts) when a sign-in linked Google to an account that already had a password. */
const LINKED_COOKIE = "tallyo_linked";

const hasLinkedCookie = () => document.cookie.split("; ").some((pair) => pair.startsWith(`${LINKED_COOKIE}=`));

/** Once, right after Google joined an existing account: what happened and what it means. */
export function LinkedNotice() {
  const [shown, setShown] = useState(hasLinkedCookie);
  useEffect(() => {
    if (shown) document.cookie = `${LINKED_COOKIE}=; Max-Age=0; path=/`;
  }, [shown]);
  if (!shown) return null;
  return (
    <PageBanner tone="ok" icon={Link01Icon} title="已連結你的 Google 帳號" onClose={() => setShown(false)}>
      這個 Email 原本就有 Tallyo 帳號，之後用 Google 或 Email 和密碼都能登入同一個帳號。
    </PageBanner>
  );
}
