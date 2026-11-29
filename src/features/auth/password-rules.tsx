import { CircleIcon, CheckIcon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { PASSWORD_MIN, passwordChecks } from "../../../password.js";

const m = messages({
  "zh-TW": { rules: "密碼規則", length: "至少 {min} 個字元", mix: "包含字母，以及數字或符號", met: "(已符合)", unmet: "(未符合)" },
  "zh-CN": { rules: "密码规则", length: "至少 {min} 个字符", mix: "包含字母，以及数字或符号", met: "（已满足）", unmet: "（未满足）" },
  en: { rules: "Password rules", length: "At least {min} characters", mix: "Letters, plus numbers or symbols", met: "(met)", unmet: "(not met)" },
});

/** The visible password rules under a new-password field, each ticking off as it is met. */
export function PasswordRules({ password, className }: { readonly password: string; readonly className?: string | undefined }) {
  const checks = passwordChecks(password);
  return (
    <ul aria-label={m("rules")} className={cx("flex flex-wrap gap-x-4 gap-y-1 text-12 text-mute-2", className)}>
      <Rule met={checks.length}>{m("length", { min: PASSWORD_MIN })}</Rule>
      <Rule met={checks.mix}>{m("mix")}</Rule>
    </ul>
  );
}

function Rule({ met, children }: { readonly met: boolean; readonly children: ReactNode }) {
  return (
    <li className={cx("flex items-center gap-1.5 transition-colors", met && "text-up")}>
      {met ? <Icon icon={CheckIcon} size={13} /> : <Icon icon={CircleIcon} size={11} strokeWidth={2} className="text-ghost" />}
      {children}
      <span className="sr-only">{met ? m("met") : m("unmet")}</span>
    </li>
  );
}
