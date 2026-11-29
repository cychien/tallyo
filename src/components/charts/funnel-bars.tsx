import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber, formatPercent } from "../../lib/format.js";

const m = messages({ "zh-TW": { drop: "流失 {percent}" }, "zh-CN": { drop: "流失 {percent}" }, en: { drop: "{percent} dropped" } });

export interface FunnelStepCount {
  readonly label: string;
  readonly count: number;
}

/** Per step after the first, the share of the previous step's people who did not reach it; null when nobody was there. */
export function funnelDropOffs(steps: readonly FunnelStepCount[]): (number | null)[] {
  return steps.slice(1).map((step, index) => {
    const before = steps[index]!.count;
    return before > 0 ? 1 - step.count / before : null;
  });
}

/** The step (index into `steps`, 1 or later) that loses the largest share of the step before it. */
export function weakestStep(steps: readonly FunnelStepCount[]): number | null {
  let weakest: number | null = null;
  let largest = -1;
  funnelDropOffs(steps).forEach((drop, index) => {
    if (drop !== null && drop > largest) {
      largest = drop;
      weakest = index + 1;
    }
  });
  return weakest;
}

const ROW = "grid grid-cols-[96px_minmax(0,1fr)_64px] gap-x-2.5";

/**
 * A horizontal funnel: one bar per step sized against the first, a soft band narrowing between
 * consecutive bars, and each step's count and drop-off. It grows to fill its container's height.
 * `highlight` marks one step's drop-off in red.
 */
export function FunnelBars({
  steps,
  highlight,
  formatCount = formatNumber,
  className,
}: {
  readonly steps: readonly FunnelStepCount[];
  readonly highlight?: number | null | undefined;
  readonly formatCount?: (count: number) => string;
  readonly className?: string | undefined;
}) {
  const first = steps[0]?.count ?? 0;
  const width = (count: number) => (first > 0 ? (count / first) * 100 : 0);
  const drops = funnelDropOffs(steps);
  return (
    <ol className={cx("flex flex-col", className)}>
      {steps.map((step, index) => (
        <li key={index} className="contents">
          {index > 0 ? (
            <div aria-hidden className={cx(ROW, "min-h-3.5 flex-1")}>
              <span />
              <span className="relative">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
                  <polygon points={`0,0 ${width(steps[index - 1]!.count)},0 ${width(step.count)},100 0,100`} className="fill-brand" fillOpacity={0.12} />
                </svg>
              </span>
              <span />
            </div>
          ) : null}
          <div className={cx(ROW, "h-[34px] items-center text-12.5")}>
            <span className="truncate text-ink-2" title={step.label}>
              {step.label}
            </span>
            <span className="relative h-[30px]">
              <i className="absolute inset-y-0 left-0 min-w-1 rounded-[4px] bg-brand" style={{ width: `${width(step.count)}%` }} />
            </span>
            <span className="grid gap-px text-right leading-[14px] text-mute">
              {formatCount(step.count)}
              {index > 0 ? (
                <small className={cx("text-12 whitespace-nowrap", highlight === index ? "font-medium text-danger" : "text-faint")}>{m("drop", { percent: formatPercent(drops[index - 1] ?? null) })}</small>
              ) : null}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
