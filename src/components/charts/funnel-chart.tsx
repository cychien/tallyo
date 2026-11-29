import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber, formatPercent } from "../../lib/format.js";
import { Icon, type IconData } from "../icon.js";

const m = messages({
  "zh-TW": { allVisitors: "全部訪客", entered: "進入漏斗", ofPrevious: "上一步的 {percent}", drop: "流失 {percent}" },
  "zh-CN": { allVisitors: "全部访客", entered: "进入漏斗", ofPrevious: "上一步的 {percent}", drop: "流失 {percent}" },
  en: { allVisitors: "All visitors", entered: "Entered the funnel", ofPrevious: "{percent} of the previous step", drop: "{percent} dropped" },
});

export interface FunnelChartStep {
  readonly key: string;
  readonly label: string;
  readonly icon?: IconData | undefined;
  /** People who reached this step. */
  readonly count: number;
  /** The same step for the comparison population, drawn as a wide pale bar behind. */
  readonly baseline?: number | undefined;
}

const PRIMARY = "var(--color-brand)";
const BASELINE_BAR = "var(--color-line)";
const BASELINE_SWATCH = "var(--color-line-3)";
const BAR_HEIGHT = 200;

/** From which page-column width the steps stand as columns; narrower, they stack as rows. */
const COLUMNS_FROM: Readonly<Record<number, { readonly rows: string; readonly columns: string }>> = {
  2: { rows: "@2xl/main:hidden", columns: "hidden @2xl/main:block" },
  3: { rows: "@2xl/main:hidden", columns: "hidden @2xl/main:block" },
  4: { rows: "@3xl/main:hidden", columns: "hidden @3xl/main:block" },
  5: { rows: "@4xl/main:hidden", columns: "hidden @4xl/main:block" },
  6: { rows: "@4xl/main:hidden", columns: "hidden @4xl/main:block" },
  7: { rows: "@5xl/main:hidden", columns: "hidden @5xl/main:block" },
  8: { rows: "@5xl/main:hidden", columns: "hidden @5xl/main:block" },
};

interface StepFigures {
  readonly step: FunnelChartStep;
  /** Of the first step, for the bar and the figure above it. */
  readonly share: number | null;
  readonly baselineShare: number | null;
  /** Of the step before; null on the first step. */
  readonly fromPrevious: number | null;
  readonly baselineFromPrevious: number | null;
  /** Lost on the way to the next step; null on the last. */
  readonly drop: number | null;
}

function ratio(part: number | undefined, whole: number | undefined): number | null {
  return part === undefined || whole === undefined || whole <= 0 ? null : part / whole;
}

function figuresOf(steps: readonly FunnelChartStep[]): readonly StepFigures[] {
  const first = steps[0];
  return steps.map((step, index) => {
    const previous = steps[index - 1];
    const next = steps[index + 1];
    const toNext = next ? ratio(next.count, step.count) : null;
    return {
      step,
      share: ratio(step.count, first?.count),
      baselineShare: ratio(step.baseline, first?.baseline),
      fromPrevious: previous ? ratio(step.count, previous.count) : null,
      baselineFromPrevious: previous ? ratio(step.baseline, previous.baseline) : null,
      drop: toNext === null ? null : 1 - toNext,
    };
  });
}

function worstDrop(figures: readonly StepFigures[]): number {
  let worst = -1;
  figures.forEach((figure, index) => {
    if (figure.drop !== null && figure.drop > 0 && (worst < 0 || figure.drop > figures[worst]!.drop!)) worst = index;
  });
  return worst;
}

function shareText(share: number | null): string {
  if (share === null) return "–";
  return share > 0 && share < 0.01 ? formatPercent(share, 1) : formatPercent(share, 0);
}

function barExtent(share: number | null): string {
  if (share === null || share <= 0) return "0";
  return `max(2px, ${Math.min(1, share) * 100}%)`;
}

/**
 * A funnel as vertical step columns: each bar is its share of the first step, with the drop-off
 * between steps (the worst in red) and each step's count under it. Steps with a `baseline`
 * overlay the comparison population as wider pale bars. On a narrow page column the steps stack.
 */
export function FunnelChart({
  steps,
  baselineLabel = m("allVisitors"),
  firstNote = m("entered"),
}: {
  readonly steps: readonly FunnelChartStep[];
  readonly baselineLabel?: string;
  readonly firstNote?: string;
}) {
  const figures = figuresOf(steps);
  const worst = worstDrop(figures);
  const layout = COLUMNS_FROM[Math.min(8, Math.max(2, steps.length))]!;
  const props = { figures, worst, baselineLabel, firstNote };
  return (
    <>
      <StackedFunnel {...props} className={layout.rows} />
      <ColumnFunnel {...props} className={layout.columns} />
    </>
  );
}

interface LayoutProps {
  readonly figures: readonly StepFigures[];
  readonly worst: number;
  readonly baselineLabel: string;
  readonly firstNote: string;
  readonly className: string;
}

function ColumnFunnel({ figures, worst, baselineLabel, firstNote, className }: LayoutProps) {
  const gap = figures.length >= 6 ? 64 : 84;
  const template = figures.map(() => "minmax(88px, 1fr)").join(` ${gap}px `);
  return (
    <div className={cx("overflow-x-auto", className)}>
      <div className="relative grid min-w-fit pt-2 pr-[22px] pb-5 pl-[62px]" style={{ gridTemplateColumns: template }}>
        <div aria-hidden className="pointer-events-none absolute top-[30px] right-[22px] left-[62px]" style={{ height: BAR_HEIGHT }}>
          {[1, 0.75, 0.5, 0.25, 0].map((tick) => (
            <div key={tick} className={cx("absolute inset-x-0 border-t", tick === 0 ? "border-line-4" : "border-line-2")} style={{ top: (1 - tick) * BAR_HEIGHT }}>
              <span className="absolute top-[-7px] right-[calc(100%+10px)] text-12 text-faint">{formatPercent(tick, 0)}</span>
            </div>
          ))}
        </div>
        {figures.map((figure, index) => (
          <ColumnStep key={figure.step.key} figure={figure} index={index} worst={worst} baselineLabel={baselineLabel} firstNote={firstNote} last={index === figures.length - 1} />
        ))}
      </div>
    </div>
  );
}

function ColumnStep({ figure, index, worst, baselineLabel, firstNote, last }: { readonly figure: StepFigures; readonly index: number; readonly worst: number; readonly baselineLabel: string; readonly firstNote: string; readonly last: boolean }) {
  const { step } = figure;
  const hasBaseline = step.baseline !== undefined;
  return (
    <>
      <div className="@container/step relative z-[1] grid min-w-0 content-start gap-1.5">
        <span className="h-[18px] text-center text-12 font-medium text-mute">{shareText(figure.share)}</span>
        <div className="relative" style={{ height: BAR_HEIGHT }}>
          {hasBaseline ? <i className="absolute inset-x-0 bottom-0 rounded-[6px_6px_2px_2px]" style={{ height: barExtent(figure.baselineShare), background: BASELINE_BAR }} /> : null}
          <i className="absolute bottom-0 left-[20%] w-[60%] rounded-[6px_6px_2px_2px]" style={{ height: barExtent(figure.share), background: PRIMARY }} />
        </div>
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-13 font-medium text-ink-2">
          {step.icon ? <Icon icon={step.icon} size={14} className="text-mute-2" /> : null}
          <span className="truncate" title={step.label}>
            {step.label}
          </span>
        </div>
        <StepCount figure={figure} index={index} firstNote={firstNote} size="lg" />
        {hasBaseline ? <BaselineNote figure={figure} index={index} label={baselineLabel} /> : null}
      </div>
      {last ? null : (
        <div className="relative z-[1] mt-[22px] flex flex-col items-center justify-center" style={{ height: BAR_HEIGHT }}>
          <DropPill drop={figure.drop} worst={index === worst} />
        </div>
      )}
    </>
  );
}

function StackedFunnel({ figures, worst, baselineLabel, firstNote, className }: LayoutProps) {
  return (
    <ol className={cx("grid px-[18px] pt-1 pb-[18px]", className)}>
      {figures.map((figure, index) => {
        const { step } = figure;
        const hasBaseline = step.baseline !== undefined;
        return (
          <li key={step.key} className="grid gap-1.5">
            <div className="flex min-w-0 items-center gap-1.5 text-13 font-medium text-ink-2">
              {step.icon ? <Icon icon={step.icon} size={14} className="text-mute-2" /> : null}
              <span className="truncate">{step.label}</span>
              <span className="ml-auto pl-2 text-12 font-medium text-mute">{shareText(figure.share)}</span>
            </div>
            <div className="relative h-7">
              {hasBaseline ? <i className="absolute inset-y-0 left-0 rounded-[2px_6px_6px_2px]" style={{ width: barExtent(figure.baselineShare), background: BASELINE_BAR }} /> : null}
              <i className="absolute inset-y-[20%] left-0 rounded-[2px_6px_6px_2px]" style={{ width: barExtent(figure.share), background: PRIMARY }} />
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <StepCount figure={figure} index={index} firstNote={firstNote} size="md" />
              {hasBaseline ? <BaselineNote figure={figure} index={index} label={baselineLabel} /> : null}
            </div>
            {index < figures.length - 1 ? (
              <div className="flex items-center gap-2 py-2.5">
                <DropPill drop={figure.drop} worst={index === worst} />
                <span aria-hidden className="h-px flex-1 bg-line-2" />
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function StepCount({ figure, index, firstNote, size }: { readonly figure: StepFigures; readonly index: number; readonly firstNote: string; readonly size: "md" | "lg" }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <b className={cx("font-semibold tracking-[-0.02em] text-ink", size === "lg" ? "text-20" : "text-17")}>{formatNumber(figure.step.count)}</b>
      <span className={cx("text-12 text-mute", size === "lg" && "@max-[160px]/step:basis-full")}>{index === 0 ? firstNote : m("ofPrevious", { percent: formatPercent(figure.fromPrevious) })}</span>
    </div>
  );
}

function BaselineNote({ figure, index, label }: { readonly figure: StepFigures; readonly index: number; readonly label: string }) {
  return (
    <div className="text-12 text-faint">
      {label} {index === 0 ? formatNumber(figure.step.baseline) : formatPercent(figure.baselineFromPrevious)}
    </div>
  );
}

function DropPill({ drop, worst }: { readonly drop: number | null; readonly worst: boolean }) {
  return (
    <span className={cx("rounded-full px-[7px] py-[3px] text-11.5 font-medium whitespace-nowrap", worst ? "bg-danger-soft text-danger" : "bg-well text-ink-2")}>
      {m("drop", { percent: formatPercent(drop) })}
    </span>
  );
}

/** The two populations a FunnelChart with baselines shows, as color swatches. */
export function FunnelLegend({ primary, baseline = m("allVisitors") }: { readonly primary: string; readonly baseline?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-12 text-mute">
      {[
        { label: primary, color: PRIMARY },
        { label: baseline, color: BASELINE_SWATCH },
      ].map((item) => (
        <span key={item.label} className="inline-flex min-w-0 items-center gap-1.5">
          <i className="size-2.5 shrink-0 rounded-[3px]" style={{ background: item.color }} />
          <span className="truncate">{item.label}</span>
        </span>
      ))}
    </div>
  );
}
