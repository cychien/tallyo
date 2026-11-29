import { Alert02Icon, SquareLock02Icon, CheckIcon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { errorMessage } from "../../lib/format.js";
import { issuesOf } from "./issues.js";

const m = messages({
  "zh-TW": { invalid: "有欄位的格式不對，請修正後再儲存", saved: "已儲存" },
  "zh-CN": { invalid: "部分字段格式有误，请修正后再保存", saved: "已保存" },
  en: { invalid: "Some fields aren't in the right format. Fix them and save again", saved: "Saved" },
});

/** The left side of a settings card's footer: the save's error, 已儲存, or a standing note. */
export function SaveStatus({ error, saved, hint }: { readonly error?: unknown; readonly saved?: boolean; readonly hint?: ReactNode }) {
  if (error) {
    return (
      <span role="alert" className="flex min-w-0 items-start gap-1.5 text-danger">
        <Icon icon={Alert02Icon} size={14} className="mt-px shrink-0" />
        <span className="min-w-0 break-words">{issuesOf(error).length > 0 ? m("invalid") : errorMessage(error)}</span>
      </span>
    );
  }
  if (saved) {
    return (
      <span role="status" className="inline-flex items-center gap-[5px] font-medium text-up">
        <Icon icon={CheckIcon} size={14} />
        {m("saved")}
      </span>
    );
  }
  return hint ? <span className="min-w-0">{hint}</span> : null;
}

/** A footer note about who may do this (只有擁有者可以刪除). */
export function LockedNote({ children }: { readonly children: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-start gap-1.5">
      <Icon icon={SquareLock02Icon} size={14} className="mt-[2px] shrink-0 pixel-center text-faint" />
      <span>{children}</span>
    </span>
  );
}
