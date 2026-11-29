import { Alert02Icon, ArrowDown02Icon, ArrowUp02Icon, CheckmarkCircle02Icon, Copy01Icon, InformationCircleIcon, CheckIcon } from "@hugeicons/core-free-icons";
import { type ReactNode, useState } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon, type IconData } from "../icon.js";
import { Button, type ButtonSize } from "./button.js";

const m = messages({ "zh-TW": { copy: "複製", copied: "已複製" }, "zh-CN": { copy: "复制", copied: "已复制" }, en: { copy: "Copy", copied: "Copied" } });

export type NoticeTone = "info" | "ok" | "warn" | "error";

const NOTICE: Record<NoticeTone, { readonly box: string; readonly icon: string; readonly glyph: IconData }> = {
  info: { box: "bg-[#f6f4ef] text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line)]", icon: "text-mute-2", glyph: InformationCircleIcon },
  ok: { box: "bg-brand-soft text-brand-ink shadow-[inset_0_0_0_1px_#d3e6db]", icon: "text-brand", glyph: CheckmarkCircle02Icon },
  warn: { box: "bg-warn-soft text-warn-ink shadow-[inset_0_0_0_1px_var(--color-warn-line)]", icon: "text-[#b57a1e]", glyph: Alert02Icon },
  error: { box: "bg-danger-soft text-danger-ink shadow-[inset_0_0_0_1px_var(--color-danger-line)]", icon: "text-danger", glyph: Alert02Icon },
};

/** A banner inside a page or card: what happened, what it means, and one action. */
export function Notice({ tone = "info", title, children, action, icon, className }: { readonly tone?: NoticeTone; readonly title?: ReactNode; readonly children?: ReactNode; readonly action?: ReactNode; readonly icon?: IconData; readonly className?: string | undefined }) {
  const look = NOTICE[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("flex items-start gap-2.5 rounded-lg px-3.5 py-[11px] text-13 leading-[20px]", look.box, className)}>
      <Icon icon={icon ?? look.glyph} size={16} className={cx("mt-0.5", look.icon)} />
      <div className="min-w-0 flex-1">
        {title ? <b className="block font-medium">{title}</b> : null}
        {children}
      </div>
      {action ? <div className="shrink-0 self-center">{action}</div> : null}
    </div>
  );
}

export function useCopy(showFor = 1500): { readonly copied: boolean; readonly copy: (text: string) => void } {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: (text) => {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), showFor);
      });
    },
  };
}

export function CopyButton({
  value,
  label = m("copy"),
  variant = "secondary",
  size = "xs",
}: {
  readonly value: string;
  readonly label?: string;
  readonly variant?: "secondary" | "ghost" | "primary";
  readonly size?: ButtonSize;
}) {
  const { copied, copy } = useCopy();
  return (
    <Button size={size} variant={variant} icon={copied ? CheckIcon : Copy01Icon} onClick={() => copy(value)}>
      {copied ? m("copied") : label}
    </Button>
  );
}

/**
 * A code block with a header and a copy button. Code is the one place the mono face is used.
 * `children` may be highlighted markup; `value` is what gets copied.
 */
export function CodeBlock({ title, meta, value, children, wrap = false, className }: { readonly title?: ReactNode; readonly meta?: ReactNode; readonly value: string; readonly children?: ReactNode; readonly wrap?: boolean; readonly className?: string | undefined }) {
  return (
    <div className={cx("min-w-0 overflow-hidden rounded-lg bg-sunk shadow-[inset_0_0_0_1px_var(--color-line-3)]", className)}>
      {title ? (
        <div className="flex h-[38px] items-center gap-2 border-b border-line-2 pr-1.5 pl-[13px] text-12 text-mute-2">
          <b className="font-medium text-ink-2">{title}</b>
          {meta ? <span>{meta}</span> : null}
          <span className="ml-auto">
            <CopyButton value={value} />
          </span>
        </div>
      ) : null}
      <pre className={cx("overflow-x-auto px-3.5 pt-3 pb-[13px] font-mono text-12.5 leading-[22px] text-ink-2", wrap ? "break-all whitespace-pre-wrap" : "whitespace-pre")}>
        {children ?? value}
      </pre>
    </div>
  );
}

/** Syntax colors for code blocks, matching the designs' snippet. */
export const CODE = {
  punct: "text-faint",
  tag: "text-brand",
  attr: "text-[#9a7448]",
  comment: "text-faint",
} as const;

/** ↑ 9.1% / ↓ 4.2% / ↑ 0.04 pp. `value` is a fraction for relative changes, a difference for points. */
export function Delta({ value, kind = "relative", invert = false, className }: { readonly value: number | null | undefined; readonly kind?: "relative" | "points"; readonly invert?: boolean; readonly className?: string | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return <span className={cx("text-12 text-faint", className)}>–</span>;
  const rounded = kind === "points" ? Math.round(value * 10000) / 100 : Math.round(value * 1000) / 10;
  const direction = rounded > 0 ? "up" : rounded < 0 ? "down" : "flat";
  const good = invert ? direction === "down" : direction === "up";
  const text = kind === "points" ? `${Math.abs(rounded).toFixed(2)} pp` : `${Math.abs(rounded).toFixed(1)}%`;
  return (
    <span className={cx("inline-flex items-center gap-0.5 text-12 font-medium whitespace-nowrap", direction === "flat" ? "text-mute-2" : good ? "text-up" : "text-down", className)}>
      {direction === "flat" ? null : <Icon icon={direction === "up" ? ArrowUp02Icon : ArrowDown02Icon} size={11} strokeWidth={2.4} />}
      {text}
    </span>
  );
}

/** A thin share bar in a table cell. */
export function ShareBar({ value, color = "var(--color-brand)", className }: { readonly value: number; readonly color?: string; readonly className?: string | undefined }) {
  return (
    <span className={cx("relative block h-1.5 overflow-hidden rounded-[3px] bg-well", className)}>
      <i className="absolute inset-y-0 left-0 rounded-[3px]" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </span>
  );
}

/** Usage against a limit, with an optional hatched projection to the end of the period. */
export function Meter({ value, projected, tone = "brand", label }: { readonly value: number; readonly projected?: number | undefined; readonly tone?: "brand" | "warn"; readonly label: string }) {
  const clamp = (n: number) => `${Math.max(0, Math.min(1, n)) * 100}%`;
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="relative h-2.5 overflow-hidden rounded-[5px] bg-well">
      {projected !== undefined ? (
        <i className="absolute inset-y-0 left-0 rounded-[5px] bg-[repeating-linear-gradient(-45deg,#bfd8cb_0_3px,#e3efe8_3px_6px)]" style={{ width: clamp(projected) }} />
      ) : null}
      <i className={cx("absolute inset-y-0 left-0 z-[1] rounded-l-[5px]", tone === "warn" ? "bg-warn" : "bg-brand", value >= 1 && "rounded-r-[5px]")} style={{ width: clamp(value) }} />
    </div>
  );
}

export function Skeleton({ className }: { readonly className?: string | undefined }) {
  return <div className={cx("animate-pulse rounded-lg bg-well", className)} />;
}

export function EmptyState({ icon, title, children, action, className }: { readonly icon?: IconData; readonly title: ReactNode; readonly children?: ReactNode; readonly action?: ReactNode; readonly className?: string | undefined }) {
  return (
    <div className={cx("grid justify-items-center gap-2 px-6 py-10 text-center", className)}>
      {icon ? (
        <span className="grid size-10 place-items-center rounded-xl bg-well text-mute">
          <Icon icon={icon} size={20} />
        </span>
      ) : null}
      <p className="text-12.5 text-mute-2">{title}</p>
      {children ? <p className="max-w-sm text-12 leading-relaxed text-faint">{children}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
