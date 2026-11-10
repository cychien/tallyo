import { CircleIcon, CheckIcon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { Icon } from "../../components/icon.js";
import { cx } from "../../lib/cx.js";
import { PASSWORD_MIN, passwordChecks } from "../../../password.js";

/** The visible password rules under a new-password field, each ticking off as it is met. */
export function PasswordRules({ password, className }: { readonly password: string; readonly className?: string | undefined }) {
  const checks = passwordChecks(password);
  return (
    <ul aria-label="密碼規則" className={cx("flex flex-wrap gap-x-4 gap-y-1 text-11.5 text-mute-2", className)}>
      <Rule met={checks.length}>至少 {PASSWORD_MIN} 個字元</Rule>
      <Rule met={checks.mix}>包含字母，以及數字或符號</Rule>
    </ul>
  );
}

function Rule({ met, children }: { readonly met: boolean; readonly children: ReactNode }) {
  return (
    <li className={cx("flex items-center gap-1.5 transition-colors", met && "text-up")}>
      {met ? <Icon icon={CheckIcon} size={13} /> : <Icon icon={CircleIcon} size={11} strokeWidth={2} className="text-ghost" />}
      {children}
      <span className="sr-only">{met ? "（已符合）" : "（未符合）"}</span>
    </li>
  );
}
