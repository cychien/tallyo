import type { ChatUiComponents } from "@parlor/client/react";

import { cx } from "../lib/cx.js";
import { formatMoney, formatNumber, formatPercent } from "../lib/format.js";
import type { chatUi } from "./chat-ui-catalog.js";

type Format = "number" | "money" | "percent";

function formatValue(value: number, format: Format, currency: string): string {
  if (format === "money") return formatMoney(value, currency);
  if (format === "percent") return formatPercent(value);
  return formatNumber(value);
}

function signed(value: number, format: Format, currency: string): string {
  const text = formatValue(Math.abs(value), format, currency);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/** The app's components for what the agent shows in the chat. */
export const CHAT_UI: ChatUiComponents<typeof chatUi> = {
  Card: ({ title, children }) => (
    <section aria-label={title} className="rounded-xl border border-line bg-white px-3.5 pt-3 pb-3.5">
      <h3 className="text-12.5 text-mute">{title}</h3>
      <div className="mt-2.5 flex flex-col gap-3.5">{children}</div>
    </section>
  ),
  Metrics: ({ items, currency }) => (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-3">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="truncate text-12 text-mute-2">{item.label}</dt>
          <dd className="mt-0.5 text-17 font-semibold tracking-[-0.01em] text-ink tabular-nums">
            {formatValue(item.value, item.format, currency)}
          </dd>
          {item.change !== undefined ? (
            <dd className={cx("text-12 tabular-nums", item.change > 0 ? "text-up" : item.change < 0 ? "text-down" : "text-mute-2")}>
              {signed(item.change, "percent", currency)}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  ),
  ChangeBars: ({ rows, format, currency }) => {
    const largest = Math.max(...rows.map((row) => Math.abs(row.value)), 1);
    const hasDrop = rows.some((row) => row.value < 0);
    return (
      <ul className="flex flex-col gap-1.5">
        {rows.map((row) => {
          const width = `${(Math.abs(row.value) / largest) * (hasDrop ? 50 : 100)}%`;
          return (
            <li key={row.label} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-2.5 text-13">
              <span className="truncate text-ink-2">{row.label}</span>
              <span className="relative h-3">
                {hasDrop ? <span aria-hidden="true" className="absolute inset-y-[-3px] left-1/2 w-px bg-line-3" /> : null}
                <span
                  aria-hidden="true"
                  style={{
                    width,
                    minWidth: row.value === 0 ? 0 : 3,
                    ...(row.value < 0 ? { right: hasDrop ? "50%" : undefined } : { left: hasDrop ? "50%" : 0 }),
                  }}
                  className={cx("absolute inset-y-0 rounded-[3px]", row.value < 0 ? "bg-down/55" : "bg-brand")}
                />
              </span>
              <span className={cx("min-w-14 text-right tabular-nums", row.value < 0 ? "text-down" : "text-ink")}>
                {signed(row.value, format, currency)}
              </span>
            </li>
          );
        })}
      </ul>
    );
  },
};
