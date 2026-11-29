import type { CSSProperties, ReactNode } from "react";

import { Card, CardHeader } from "../../components/ui/card.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatDuration } from "../../lib/format.js";
import { settling } from "../report/settling.js";

const m = messages({
  "zh-TW": { title: "步驟間隔", sub: "每一步驟轉換的中位數時間", none: "這段期間沒有人走到這一步" },
  "zh-CN": { title: "步骤间隔", sub: "每一步转化所需时间的中位数", none: "这段期间没有人走到这一步" },
  en: { title: "Time between steps", sub: "Median time to convert at each step", none: "Nobody reached this step in this period" },
});

/** 步驟間隔: the median time from each step to the next, over the people who made it. */
export function StepIntervals({
  labels,
  medians,
  actions,
  stale = false,
  className,
}: {
  readonly labels: readonly string[];
  readonly medians: readonly (number | null)[] | undefined;
  readonly actions?: ReactNode;
  /** Earlier medians shown while the ones asked for load. */
  readonly stale?: boolean;
  readonly className?: string | undefined;
}) {
  if (!medians || medians.length === 0) return null;
  const count = medians.length;
  const md = Math.min(count, 2);
  const lg = Math.min(count, 4);
  return (
    <Card className={className}>
      <CardHeader title={m("title")} sub={m("sub")} actions={actions} />
      <div aria-busy={stale || undefined} className={cx("overflow-hidden rounded-b-card border-t border-line-2", settling(stale))}>
        <div
          className="-mr-px -mb-px grid grid-cols-1 @xl/main:grid-cols-[repeat(var(--cols-md),minmax(0,1fr))] @4xl/main:grid-cols-[repeat(var(--cols-lg),minmax(0,1fr))]"
          style={{ "--cols-md": md, "--cols-lg": lg, "--last-md": md - ((count - 1) % md), "--last-lg": lg - ((count - 1) % lg) } as CSSProperties}
        >
          {medians.map((seconds, index) => (
            <div
              key={index}
              className={cx(
                "grid content-start gap-1 border-r border-b border-line-2 px-[18px] pt-3.5 pb-4",
                index === count - 1 && "@xl/main:[grid-column:span_var(--last-md)] @4xl/main:[grid-column:span_var(--last-lg)]",
              )}
            >
              <span className="text-12.5 text-mute">
                {labels[index]} → {labels[index + 1]}
              </span>
              {seconds === null ? (
                <b className="text-20 font-medium tracking-[-0.02em] text-faint" title={m("none")}>
                  –
                </b>
              ) : (
                <b className="text-20 font-medium tracking-[-0.02em] text-ink">{formatDuration(seconds)}</b>
              )}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}
