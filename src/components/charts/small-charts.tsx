import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatPercent } from "../../lib/format.js";

const m = messages({ "zh-TW": { less: "少", more: "多" }, "zh-CN": { less: "少", more: "多" }, en: { less: "Less", more: "More" } });

/** A tiny line: sidebar site rows, saved report thumbnails. Scales to its box. */
export function Sparkline({ values, color = "var(--color-brand)", width = 52, height = 18, className, dot = false, area = false }: { readonly values: readonly number[]; readonly color?: string; readonly width?: number; readonly height?: number; readonly className?: string | undefined; readonly dot?: boolean; readonly area?: boolean }) {
  if (values.length < 2) return <svg width={width} height={height} className={className} aria-hidden />;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => [1 + (index / (values.length - 1)) * (width - 2), height - 2 - ((value - min) / span) * (height - 4)] as const);
  const last = points[points.length - 1]!;
  const line = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      {area ? <path d={`${line} L${last[0].toFixed(1)} ${height} L${points[0]![0].toFixed(1)} ${height} Z`} fill={color} fillOpacity={0.08} /> : null}
      <path d={line} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {dot ? <circle cx={last[0]} cy={last[1]} r="2.5" fill={color} /> : null}
    </svg>
  );
}

/**
 * Several tiny lines on one shared scale, each ending in a dot: an experiment's variants side by
 * side. A null value leaves a gap before a line's first point; a line of one point is its dot.
 */
export function MultiSparkline({
  series,
  width = 132,
  height = 36,
  className,
}: {
  /** A `dashed` line is a reference, such as an average, and ends without a dot. */
  readonly series: readonly { readonly values: readonly (number | null)[]; readonly color: string; readonly dashed?: boolean }[];
  readonly width?: number;
  readonly height?: number;
  readonly className?: string | undefined;
}) {
  const all = series.flatMap((line) => line.values.filter((value): value is number => value !== null));
  const length = Math.max(0, ...series.map((line) => line.values.length));
  const max = Math.max(...all);
  const min = Math.min(...all);
  const span = max - min || 1;
  const x = (index: number) => (length < 2 ? width / 2 : 3 + (index / (length - 1)) * (width - 6));
  const y = (value: number) => height - 3 - ((value - min) / span) * (height - 6);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={className} aria-hidden>
      <line x1="0" y1={height - 0.5} x2={width} y2={height - 0.5} stroke="var(--color-line-2)" />
      {series.map((line, order) => {
        const points = line.values.flatMap((value, index) => (value === null ? [] : [[x(index), y(value)] as const]));
        if (points.length === 0) return null;
        const last = points[points.length - 1]!;
        const path = points.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`).join(" ");
        return (
          <g key={order}>
            <path d={path} fill="none" stroke={line.color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={line.dashed ? "3 3" : undefined} />
            {line.dashed && points.length > 1 ? null : <circle cx={last[0]} cy={last[1]} r="2.4" fill={line.color} />}
          </g>
        );
      })}
    </svg>
  );
}

/** Minute bars for the live tile: the last bar is the current minute, in full brand green. */
export function MinuteBars({ values, className }: { readonly values: readonly number[]; readonly className?: string | undefined }) {
  const max = Math.max(1, ...values);
  return (
    <div className={cx("flex h-4 items-end gap-0.5", className)} aria-hidden>
      {values.map((value, index) => (
        <b key={index} className={cx("flex-1 rounded-[1px]", index === values.length - 1 ? "bg-brand" : "bg-brand-line")} style={{ height: `${Math.max(12, (value / max) * 100)}%` }} />
      ))}
    </div>
  );
}

export interface MixPart {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

/** A stacked share bar with a legend: the channel mix above the source ranking. */
export function MixBar({ parts, legendLimit = 5 }: { readonly parts: readonly MixPart[]; readonly legendLimit?: number }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  if (total <= 0) return null;
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]">
        {parts.map((part) => (
          <i key={part.key} className="block h-full" title={`${part.label} ${formatPercent(part.value / total, 0)}`} style={{ width: `${(part.value / total) * 100}%`, background: part.color }} />
        ))}
      </div>
      <div className="mt-[9px] flex flex-wrap gap-x-3.5 gap-y-1 text-12 text-ink-2">
        {parts.slice(0, legendLimit).map((part) => (
          <span key={part.key} className="flex items-center gap-1.5">
            <i className="size-2 rounded-[2px]" style={{ background: part.color }} />
            {part.label}
            <b className="font-medium text-mute">{formatPercent(part.value / total, 0)}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

const HEAT = ["var(--color-heat-0)", "var(--color-heat-1)", "var(--color-heat-2)", "var(--color-heat-3)", "var(--color-heat-4)", "var(--color-heat-5)", "var(--color-heat-6)", "var(--color-heat-7)"] as const;

export function heatColor(ratio: number): string {
  if (!(ratio > 0)) return HEAT[0];
  return HEAT[Math.min(HEAT.length - 1, 1 + Math.floor(ratio * (HEAT.length - 1)))]!;
}

/** The 少 → 多 scale under a heatmap or map. */
export function HeatLegend({ className }: { readonly className?: string | undefined }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-12 text-faint", className)}>
      {m("less")}
      <span className="flex gap-0.5">
        {HEAT.slice(1).map((color) => (
          <i key={color} className="h-2 w-3.5 rounded-[2px]" style={{ background: color }} />
        ))}
      </span>
      {m("more")}
    </span>
  );
}
