import type { ReactNode } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { channelColor } from "../../lib/channels.js";

const m = messages({ "zh-TW": { soon: "即將推出" }, "zh-CN": { soon: "即将推出" }, en: { soon: "Coming soon" } });

export type BadgeTone = "neutral" | "green" | "brand" | "amber" | "red" | "outline";

const TONES: Record<BadgeTone, string> = {
  neutral: "bg-well text-mute",
  green: "bg-mist text-[#24604b]",
  brand: "bg-brand-soft text-brand-ink",
  amber: "bg-[#fbf0dd] text-warn-mute",
  red: "bg-[#f8e6e3] text-[#a33327]",
  outline: "bg-white text-brand-ink shadow-[inset_0_0_0_1px_var(--color-brand-line)]",
};

/** A small square label (角色, 已產生, 試用中). `dot` adds a leading dot in the text color. */
export function Badge({ children, tone = "neutral", dot = false, size = "md", className }: { readonly children: ReactNode; readonly tone?: BadgeTone; readonly dot?: boolean; readonly size?: "sm" | "md"; readonly className?: string | undefined }) {
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-[5px] rounded-sm font-medium whitespace-nowrap",
        size === "sm" ? "h-[18px] px-1.5 text-10.5" : "h-[22px] px-2 text-11.5",
        TONES[tone],
        className,
      )}
    >
      {dot ? <i className="size-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
}

/** A rounded status pill: `live` has a halo dot (收集中, 8 秒前收到事件). */
export function StatusPill({ children, tone = "live" }: { readonly children: ReactNode; readonly tone?: "live" | "warn" | "neutral" }) {
  return (
    <span
      className={cx(
        "inline-flex h-[22px] shrink-0 items-center gap-1.5 rounded-full px-[9px] text-11.5 font-medium whitespace-nowrap",
        tone === "live" && "bg-brand-soft text-brand",
        tone === "warn" && "bg-[#fbf0dd] text-warn-mute",
        tone === "neutral" && "bg-well text-mute",
      )}
    >
      <i
        className={cx(
          "size-1.5 rounded-full",
          tone === "live" && "bg-brand shadow-[0_0_0_3px_#dcebe3]",
          tone === "warn" && "bg-warn",
          tone === "neutral" && "bg-faint",
        )}
      />
      {children}
    </span>
  );
}

/** A channel's tag next to a source name: a colored square and the channel name. */
export function ChannelTag({ channel, className }: { readonly channel: string; readonly className?: string | undefined }) {
  return <ColorTag color={channelColor(channel)} className={className}>{channel}</ColorTag>;
}

export function ColorTag({ color, children, className }: { readonly color: string; readonly children: ReactNode; readonly className?: string | undefined }) {
  return (
    <span className={cx("inline-flex h-5 shrink-0 items-center gap-[5px] rounded-sm bg-well px-[7px] text-11 font-medium whitespace-nowrap text-mute", className)}>
      <i className="size-1.5 rounded-[2px]" style={{ background: color }} />
      {children}
    </span>
  );
}

/** A small rounded rectangle chip for conditions and filters in summaries (近 30 天, 國家 是 香港). */
export function Chip({ children, className }: { readonly children: ReactNode; readonly className?: string | undefined }) {
  return <span className={cx("inline-flex h-7 items-center gap-1.5 rounded-md bg-well px-2.5 text-13 text-ink-2 [&>svg]:pixel-center", className)}>{children}</span>;
}

/** The sidebar's "即將推出" tag. */
export function SoonTag({ children = m("soon") }: { readonly children?: ReactNode }) {
  return <em className="ml-auto h-[18px] rounded-xs bg-sidebar-chip px-1.5 text-10.5 leading-[18px] font-medium not-italic text-mute-2">{children}</em>;
}
