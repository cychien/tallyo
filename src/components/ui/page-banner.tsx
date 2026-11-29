import { Cancel01Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon, type IconData } from "../icon.js";
import { IconButton } from "./button.js";
import type { NoticeTone } from "./feedback.js";

const m = messages({ "zh-TW": { dismiss: "關閉提示" }, "zh-CN": { dismiss: "关闭提示" }, en: { dismiss: "Dismiss" } });

export const BANNER_TONES: Record<NoticeTone, { readonly bar: string; readonly icon: string; readonly pill: string }> = {
  info: { bar: "border-line-2 bg-[#f6f4ef] text-ink-2", icon: "text-mute-2", pill: "bg-[#f6f4ef] text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)]" },
  ok: { bar: "border-[#d3e6db] bg-brand-soft text-brand-ink", icon: "text-brand", pill: "bg-brand-soft text-brand-ink shadow-[inset_0_0_0_1px_#d3e6db]" },
  warn: { bar: "border-warn-line bg-warn-soft text-warn-ink", icon: "text-[#b57a1e]", pill: "bg-warn-soft text-warn-ink shadow-[inset_0_0_0_1px_var(--color-warn-line)]" },
  error: { bar: "border-danger-line bg-danger-soft text-danger-ink", icon: "text-danger", pill: "bg-danger-soft text-danger-ink shadow-[inset_0_0_0_1px_var(--color-danger-line)]" },
};

/** A full-width strip under the page header: what is going on in one line, one action, and a close button unless it must stay. */
export function PageBanner({
  tone,
  icon,
  title,
  action,
  onClose,
  below,
}: {
  readonly tone: NoticeTone;
  readonly icon: IconData;
  readonly title: ReactNode;
  readonly action?: ReactNode;
  readonly onClose?: (() => void) | undefined;
  readonly below?: ReactNode;
}) {
  const look = BANNER_TONES[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("shrink-0 border-b", look.bar)}>
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-13 @3xl/main:px-8">
        <Icon icon={icon} size={16} className={cx("shrink-0", look.icon)} />
        <p className="min-w-0 flex-1 basis-60 font-medium">{title}</p>
        {action || onClose ? (
          <div className="flex shrink-0 items-center gap-1">
            {action}
            {onClose ? <IconButton icon={Cancel01Icon} label={m("dismiss")} size="sm" iconSize={12} onClick={onClose} className="-mr-1.5 text-current opacity-70 hover:opacity-100" /> : null}
          </div>
        ) : null}
      </div>
      {below ? <div className="mx-auto w-full max-w-[1600px] px-4 pb-2 @3xl/main:px-8">{below}</div> : null}
    </div>
  );
}
