import type { ReactNode } from "react";

import { cx } from "../../lib/cx.js";

const TILE = "relative grid min-w-0 content-start gap-[3px] px-4 pt-[15px] pb-3.5 text-left";

/**
 * A number tile in a KPI strip: label, value, and a foot line (a delta, minute bars). Tiles sit
 * in a grid with `gap-px bg-line-2`, so the gaps draw the rules. `onSelect` makes it a button
 * that picks the chart's metric; the selected one gets the green top accent.
 */
export function KpiTile({
  label,
  value,
  foot,
  selected = false,
  onSelect,
  title,
  className,
}: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly foot?: ReactNode;
  readonly selected?: boolean;
  readonly onSelect?: (() => void) | undefined;
  readonly title?: string | undefined;
  readonly className?: string | undefined;
}) {
  const body = (
    <>
      <span className={cx("flex min-w-0 items-center text-12.5 whitespace-nowrap", selected ? "font-medium text-ink" : "text-mute-2")} title={title}>
        {label}
      </span>
      <span className="truncate text-19 font-semibold tracking-[-0.025em] text-ink @xl/main:text-21">{value}</span>
      {foot ? <span className="mt-0.5 grid min-h-[18px] gap-px text-12 whitespace-nowrap text-faint">{foot}</span> : null}
    </>
  );
  if (!onSelect) return <div className={cx(TILE, "bg-white", className)}>{body}</div>;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cx(
        TILE,
        "outline-none hover:bg-sunk active:scale-none active:bg-well focus-visible:z-[1] focus-visible:shadow-focus",
        selected ? "bg-sunk after:absolute after:inset-x-0 after:top-0 after:h-0.5 after:bg-brand" : "bg-white",
        className,
      )}
    >
      {body}
    </button>
  );
}
