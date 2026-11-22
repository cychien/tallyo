import { Fragment, useState } from "react";

import { Icon, type IconData } from "../../components/icon.js";
import { cx } from "../../lib/cx.js";

export type EventTone = "goal" | "identify" | "server" | "plain";

/** An event's kind as a small round icon on the timeline's line, tinted for goals, sign-ins and server events. */
export function EventIcon({ icon, tone }: { readonly icon: IconData; readonly tone: EventTone }) {
  return (
    <span
      className={cx(
        "relative z-[1] grid size-6 shrink-0 place-items-center rounded-full",
        tone === "goal"
          ? "bg-mist text-brand shadow-[inset_0_0_0_1px_var(--color-brand-line)]"
          : tone === "identify"
            ? "bg-tone-slate-bg text-tone-slate-fg shadow-[inset_0_0_0_1px_rgb(77_97_120/0.16)]"
            : tone === "server"
              ? "bg-well text-mute-2"
              : "bg-white text-mute shadow-[inset_0_0_0_1px_var(--color-line-3)]",
      )}
    >
      <Icon icon={icon} size={13} />
    </span>
  );
}

/** An event's properties (and order) on a gray chip cut short; a click shows them all. */
export function EventParams({ entries }: { readonly entries: readonly (readonly [string, string])[] }) {
  const [open, setOpen] = useState(false);
  if (entries.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => setOpen((current) => !current)}
      aria-expanded={open}
      className={cx(
        "min-w-0 rounded-md bg-well px-2 py-px text-left text-12 leading-[18px] text-mute-2 hover:bg-well-2",
        open ? "whitespace-normal wrap-anywhere" : "max-w-[240px] truncate",
      )}
    >
      {entries.map(([key, value], index) => (
        <Fragment key={key}>
          {index > 0 ? <span className="px-1 text-ghost">·</span> : null}
          {key} <span className="text-ink-2">{value}</span>
        </Fragment>
      ))}
    </button>
  );
}

/** Properties as the chip lists them: strings as they are, anything else as JSON. */
export function propertyEntries(properties: Readonly<Record<string, unknown>>): [string, string][] {
  return Object.entries(properties).map(([key, value]) => [key, typeof value === "string" ? value : JSON.stringify(value)]);
}
