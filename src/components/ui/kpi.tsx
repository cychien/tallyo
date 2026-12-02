import { HelpCircleIcon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";
import { Tooltip } from "./overlay.js";

const TILE = "relative grid min-w-0 content-start gap-[3px] px-4 pt-[15px] pb-3.5 text-left";

/** A KPI value that opens what it counts: underlined on hover, above the tile's own button. */
export const KPI_VALUE_LINK =
  "pointer-events-auto rounded-sm underline decoration-transparent decoration-2 underline-offset-[5px] outline-none hover:decoration-ghost focus-visible:decoration-mute-2";

/**
 * A number tile in a KPI strip: label, value, and a foot line (a delta, minute bars). Tiles sit
 * in a grid with `gap-px bg-line-2`, so the gaps draw the rules. `onSelect` makes the tile pick
 * the chart's metric, the selected one with the green top accent. The value may hold a link
 * (`KPI_VALUE_LINK`): the tile's button covers the tile from under it, so the two never nest.
 * `hint` defines how the value is counted, behind a faint question mark after the label.
 */
export function KpiTile({
  label,
  value,
  foot,
  selected = false,
  onSelect,
  hint,
  className,
}: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly foot?: ReactNode;
  readonly selected?: boolean;
  readonly onSelect?: (() => void) | undefined;
  readonly hint?: string | undefined;
  readonly className?: string | undefined;
}) {
  const labelClass = cx("flex min-w-0 items-center text-13 whitespace-nowrap", selected ? "font-medium text-ink" : "text-mute-2");
  const hintMark = hint ? (
    <Tooltip content={hint}>
      <button type="button" aria-label={hint} className="pointer-events-auto relative -my-1 shrink-0 -translate-y-[0.5px] rounded-full p-0.5 text-ghost outline-none hover:text-mute-2 focus-visible:text-mute-2 focus-visible:shadow-focus">
        <Icon icon={HelpCircleIcon} size={13} />
      </button>
    </Tooltip>
  ) : null;
  const rest = (
    <>
      <span className="pointer-events-none relative truncate text-19 font-semibold tracking-[-0.025em] text-ink @xl/main:text-21">{value}</span>
      {foot ? <span className="pointer-events-none mt-0.5 grid min-h-[18px] gap-px text-12 whitespace-nowrap text-faint">{foot}</span> : null}
    </>
  );
  if (!onSelect) {
    return (
      <div className={cx(TILE, "bg-white", className)}>
        <span className="flex min-w-0 items-center gap-0.5">
          <span className={labelClass}>{label}</span>
          {hintMark}
        </span>
        {rest}
      </div>
    );
  }
  return (
    <div
      className={cx(
        TILE,
        "has-[button[aria-pressed]:hover]:bg-sunk has-[button[aria-pressed]:active]:bg-well has-[button[aria-pressed]:focus-visible]:z-[1] has-[button[aria-pressed]:focus-visible]:shadow-focus",
        selected ? "bg-sunk after:pointer-events-none after:absolute after:inset-x-0 after:top-0 after:h-0.5 after:bg-brand" : "bg-white",
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-0.5">
        <button type="button" aria-pressed={selected} onClick={onSelect} className={cx(labelClass, "text-left outline-none active:scale-none before:absolute before:inset-0")}>
          {label}
        </button>
        {hintMark}
      </span>
      {rest}
    </div>
  );
}
