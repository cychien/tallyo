import type { Interval, TrendResult } from "../../../analytics/index.js";
import { SeriesChips } from "../../components/charts/series-chips.js";
import { TrendChart, type TrendRow } from "../../components/charts/trend-chart.js";
import { Card } from "../../components/ui/card.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { messages } from "../../i18n/index.js";
import { formatCompact, formatNumber } from "../../lib/format.js";
import { settling, useSettledView } from "../report/settling.js";
import { bucketTick, bucketTitle, currentBucket } from "../report/trend.js";
import { conversionsKey } from "./queries.js";

const m = messages({ "zh-TW": { hint: "在下方勾選目標，比較它們的完成人數趨勢。" }, "zh-CN": { hint: "在下方勾选目标，对比它们的完成人数趋势。" }, en: { hint: "Check goals below to compare how many people complete them over time." } });

export interface CheckedGoal {
  readonly id: string;
  readonly name: string;
  readonly color: string;
}

/** The checked goals' conversions over the range, one line each, keyed by the chips above. */
export function GoalTrendCard({
  checked,
  results,
  interval: asked,
  onRemove,
  stale,
}: {
  readonly checked: readonly CheckedGoal[];
  readonly results: readonly (TrendResult | undefined)[];
  readonly interval: Interval;
  readonly onRemove: (goalId: string) => void;
  /** Earlier trends shown while the ones asked for load. */
  readonly stale: boolean;
}) {
  const interval = useSettledView(asked, !stale);
  const ready = results.length > 0 && results.every((result) => result !== undefined);
  const first = results[0];
  const rows: TrendRow[] = [];
  if (ready && first) {
    const now = currentBucket(first.meta.range.timezone, interval);
    first.series.forEach((point, index) => {
      if (point.start > now) return;
      const row: Record<string, number | string | null> = { x: point.start };
      for (const goal of checked) {
        const owner = results.find((result) => result!.metrics.includes(conversionsKey(goal.id)));
        row[goal.id] = owner?.series[index]?.values[conversionsKey(goal.id)] ?? null;
      }
      rows.push(row as TrendRow);
    });
  }
  const multiDay = first ? first.meta.range.from !== first.meta.range.to : true;

  return (
    <Card>
      <div className="flex min-h-[52px] items-center px-[18px] pt-2.5 pb-1.5">
        {checked.length > 0 ? (
          <SeriesChips series={checked.map((goal) => ({ key: goal.id, label: goal.name, color: goal.color }))} onRemove={onRemove} />
        ) : (
          <p className="text-12.5 text-mute-2">{m("hint")}</p>
        )}
      </div>
      <div className="px-[18px] pt-1 pb-3">
        {!ready ? (
          <Skeleton className="h-[200px]" />
        ) : (
          <div aria-busy={stale || undefined} className={settling(stale)}>
            <TrendChart
              data={rows}
              series={checked.map((goal) => ({ key: goal.id, label: goal.name, color: goal.color }))}
              height={200}
              yWidth={40}
              formatY={(value) => (Number.isInteger(value) ? formatCompact(value) : formatNumber(value))}
              formatX={(x) => bucketTick(x, interval, multiDay)}
              formatTooltipX={(x) => bucketTitle(x, interval)}
            />
          </div>
        )}
      </div>
    </Card>
  );
}
