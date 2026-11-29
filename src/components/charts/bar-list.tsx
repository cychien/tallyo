import type { MouseEvent, ReactNode } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Skeleton } from "../ui/feedback.js";
import { useHoverTip } from "./hover-tip.js";

const m = messages({ "zh-TW": { empty: "這段期間沒有資料" }, "zh-CN": { empty: "该时间段内没有数据" }, en: { empty: "No data for this period" } });

export interface BarListRow {
  readonly key: string;
  readonly label: ReactNode;
  /** The bar's length against the longest row; null draws no bar. */
  readonly value: number | null;
  readonly display: ReactNode;
  readonly share?: ReactNode;
  readonly icon?: ReactNode;
  /** After the label, e.g. a 目標 badge. */
  readonly tag?: ReactNode;
  readonly tip?: ReactNode;
  /** False keeps this row out of `onSelect`, e.g. an empty value nothing can filter on. */
  readonly selectable?: boolean | undefined;
}

const COLUMNS = "grid-cols-[minmax(0,1fr)_minmax(64px,auto)]";
const COLUMNS_WITH_SHARE = "grid-cols-[minmax(0,1fr)_minmax(64px,auto)_minmax(56px,auto)] @sm:grid-cols-[minmax(0,1fr)_minmax(64px,auto)_minmax(96px,auto)]";

/**
 * A ranked list whose rows carry a soft bar behind the label, proportional to the value, with
 * the value and an optional share on the right (Plausible-style). Rows with `onSelect` are
 * buttons, e.g. to filter the page by that value.
 */
export function BarList({
  rows,
  labelHeader,
  valueHeader,
  shareHeader,
  onSelect,
  loading = false,
  skeletonRows = 7,
  empty = m("empty"),
  className,
}: {
  readonly rows: readonly BarListRow[];
  readonly labelHeader: ReactNode;
  readonly valueHeader: ReactNode;
  readonly shareHeader?: ReactNode;
  readonly onSelect?: ((row: BarListRow) => void) | undefined;
  readonly loading?: boolean;
  readonly skeletonRows?: number;
  readonly empty?: ReactNode;
  readonly className?: string | undefined;
}) {
  const { show, hide, tip } = useHoverTip();
  const withShare = shareHeader !== undefined;
  const max = Math.max(0, ...rows.map((row) => row.value ?? 0));
  const span = withShare ? "col-span-3" : "col-span-2";
  return (
    <div className={cx("@container flex flex-col", className)}>
      <div className={cx("grid gap-x-2.5", withShare ? COLUMNS_WITH_SHARE : COLUMNS)}>
        <div className={cx("grid h-[30px] grid-cols-subgrid items-center border-b border-line-2 px-[18px] text-12 text-faint", span)}>
          <span className="flex min-w-0 items-center">
            {labelHeader}
          </span>
          <span className="text-right font-medium whitespace-nowrap text-ink-2">
            {valueHeader}
          </span>
          {withShare ? (
            <span className="text-right whitespace-nowrap">
              {shareHeader}
            </span>
          ) : null}
        </div>
        {loading && rows.length === 0
          ? Array.from({ length: skeletonRows }, (_, index) => (
              <div key={index} className={cx("grid h-9 grid-cols-subgrid items-center px-[18px]", span)}>
                <Skeleton className="h-7 rounded-md" />
                <Skeleton className="ml-auto h-3.5 w-12" />
                {withShare ? <Skeleton className="ml-auto h-3.5 w-10" /> : null}
              </div>
            ))
          : null}
        {rows.map((row) => {
          const width = row.value !== null && max > 0 ? Math.max(0, row.value / max) : 0;
          const cells = (
            <>
              <span className="relative flex h-7 min-w-0 items-center">
                {row.value !== null ? (
                  <i
                    aria-hidden
                    className="absolute inset-y-0 -left-2 min-w-7 rounded-sm bg-[#e8f1ec] transition-[background-color] duration-100 group-hover:bg-[#d3e5da]"
                    style={{ width: `calc(${(width * 100).toFixed(2)}% + 8px)` }}
                  />
                ) : null}
                <span className="relative flex min-w-0 items-center gap-2">
                  {row.icon ? <span className="grid w-4 shrink-0 place-items-center text-13 leading-[13px] text-mute-2">{row.icon}</span> : null}
                  <span className="min-w-0 truncate text-ink-2">{row.label}</span>
                  {row.tag}
                </span>
              </span>
              <span className="text-right font-medium whitespace-nowrap text-ink">
                {row.display}
              </span>
              {withShare ? (
                <span className="text-right text-12.5 whitespace-nowrap text-mute">
                  {row.share}
                </span>
              ) : null}
            </>
          );
          const rowClass = cx("group grid h-9 grid-cols-subgrid items-center px-[18px] text-13", span);
          const hover = row.tip ? { onMouseMove: (event: MouseEvent) => show(event, row.tip), onMouseLeave: hide } : {};
          return onSelect && row.selectable !== false ? (
            <button
              key={row.key}
              type="button"
             
              onClick={() => {
                hide();
                onSelect(row);
              }}
              className={cx(rowClass, "text-left outline-none hover:bg-sunk active:scale-none active:bg-well focus-visible:bg-sunk focus-visible:shadow-[inset_2px_0_0_var(--color-brand)]")}
              {...hover}
            >
              {cells}
            </button>
          ) : (
            <div key={row.key} className={rowClass} {...hover}>
              {cells}
            </div>
          );
        })}
      </div>
      {!loading && rows.length === 0 ? <div className="grid min-h-[120px] flex-1 place-items-center px-[18px] text-center text-12.5 text-balance text-faint">{empty}</div> : null}
      {tip}
    </div>
  );
}
