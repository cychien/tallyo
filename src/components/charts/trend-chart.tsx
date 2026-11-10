import { type ReactNode, useId } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export interface TrendSeries {
  readonly key: string;
  readonly label: string;
  readonly color: string;
  /** A comparison line: dashed, no fill, under the others. */
  readonly dashed?: boolean;
  /** A soft fill under the line; the designs give it to the main series of a single-metric chart. */
  readonly fill?: boolean;
}

export type TrendRow = { readonly x: string } & Readonly<Record<string, number | string | null>>;

/**
 * The line chart every trend uses: hairline horizontal grid, quiet axes, a dark tooltip listing
 * each series. `formatY` formats both the axis and the tooltip values.
 */
export function TrendChart({
  data,
  series,
  height = 220,
  formatY,
  formatX,
  formatTooltipX,
  formatTooltipY,
  allowDecimals = false,
  yWidth = 56,
}: {
  readonly data: readonly TrendRow[];
  readonly series: readonly TrendSeries[];
  readonly height?: number;
  readonly formatY: (value: number) => string;
  readonly formatX: (x: string) => string;
  readonly formatTooltipX?: (x: string) => string;
  /** Exact values in the tooltip when the axis is compact. */
  readonly formatTooltipY?: (value: number) => string;
  /** For rates and averages, whose axis ticks fall between whole numbers. */
  readonly allowDecimals?: boolean;
  readonly yWidth?: number;
}) {
  const gradient = useId().replace(/:/g, "");
  const ordered = [...series].sort((a, b) => Number(Boolean(b.dashed)) - Number(Boolean(a.dashed)));
  return (
    <div style={{ height }} className="w-full min-w-0 [&_.recharts-surface]:overflow-visible">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 600, height }}>
        <ComposedChart data={data as TrendRow[]} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <defs>
            {series
              .filter((line) => line.fill)
              .map((line) => (
                <linearGradient key={line.key} id={`${gradient}-${line.key}`} x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0" stopColor={line.color} stopOpacity={0.12} />
                  <stop offset="1" stopColor={line.color} stopOpacity={0} />
                </linearGradient>
              ))}
          </defs>
          <CartesianGrid vertical={false} stroke="#F1EEE8" />
          <XAxis
            dataKey="x"
            tickFormatter={formatX}
            tickLine={false}
            axisLine={{ stroke: "#E2DFD8" }}
            tick={{ fontSize: 10.5, fill: "#A3A098" }}
            minTickGap={40}
            tickMargin={8}
            interval="preserveStartEnd"
          />
          <YAxis
            width={yWidth}
            tickFormatter={(value: number) => formatY(value)}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10.5, fill: "#A3A098" }}
            tickCount={5}
            allowDecimals={allowDecimals}
          />
          <Tooltip
            cursor={{ stroke: "#C9C5BC", strokeDasharray: "3 3" }}
            isAnimationActive={false}
            content={({ active, payload, label }) => <TrendTooltip active={active} row={payload?.[0]?.payload as TrendRow | undefined} label={label} series={series} formatY={formatTooltipY ?? formatY} formatX={formatTooltipX ?? formatX} />}
          />
          {ordered.map((line) =>
            line.fill ? (
              <Area
                key={line.key}
                type="linear"
                dataKey={line.key}
                name={line.label}
                stroke={line.color}
                strokeWidth={2}
                fill={`url(#${gradient}-${line.key})`}
                dot={false}
                activeDot={{ r: 3.5, strokeWidth: 2, stroke: "#fff" }}
                isAnimationActive={false}
                connectNulls
              />
            ) : (
              <Line
                key={line.key}
                type="linear"
                dataKey={line.key}
                name={line.label}
                stroke={line.color}
                strokeWidth={line.dashed ? 1.75 : 2}
                {...(line.dashed ? { strokeDasharray: "5 4" } : {})}
                dot={false}
                activeDot={line.dashed ? false : { r: 3.5, strokeWidth: 2, stroke: "#fff" }}
                isAnimationActive={false}
                connectNulls
              />
            ),
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function TrendTooltip({
  active,
  row,
  label,
  series,
  formatY,
  formatX,
}: {
  readonly active: boolean | undefined;
  readonly row: TrendRow | undefined;
  readonly label: unknown;
  readonly series: readonly TrendSeries[];
  readonly formatY: (value: number) => string;
  readonly formatX: (x: string) => string;
}) {
  if (!active || !row) return null;
  return (
    <div className="min-w-[170px] rounded-lg bg-ink px-[11px] py-[9px] text-11.5 text-[#f7f4ee] shadow-pop">
      <b className="mb-[5px] block font-medium text-[#c9c5bc]">{formatX(typeof label === "string" ? label : row.x)}</b>
      {series.map((line) => {
        const value = row[line.key];
        return (
          <div key={line.key} className="mt-[3px] flex items-center gap-[7px]">
            <i className="h-0.5 w-2.5 rounded-[1px]" style={line.dashed ? { height: 0, borderTop: `2px dashed ${line.color}` } : { background: line.color }} />
            {line.label}
            <span className="ml-auto pl-3.5 font-medium">{typeof value === "number" ? formatY(value) : "–"}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The legend row above a chart: a short line per series, dashed for comparisons. */
export function ChartLegend({ series, children }: { readonly series: readonly TrendSeries[]; readonly children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-11.5 text-mute">
      {series.map((line) => (
        <span key={line.key} className="inline-flex items-center gap-1.5">
          <svg width="16" height="4" aria-hidden>
            <line x1="0" x2="16" y1="2" y2="2" stroke={line.color} strokeWidth="2" {...(line.dashed ? { strokeDasharray: "4 3" } : {})} />
          </svg>
          {line.label}
        </span>
      ))}
      {children}
    </div>
  );
}
