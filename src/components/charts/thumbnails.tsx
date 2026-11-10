import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from "react";

import { cx } from "../../lib/cx.js";
import { heatColor } from "./small-charts.js";

const NOISE =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.055 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\") 0 0/160px 160px repeat, #fdfdfb";

/**
 * The preview well on top of a card: a quiet, paper-textured inset frame that holds one of the
 * thumbnail charts below (or a placeholder while the data loads).
 */
export function ChartThumbnail({ children, className }: { readonly children: ReactNode; readonly className?: string | undefined }) {
  return (
    <div className={cx("h-[132px] bg-white px-1.5 pt-1.5", className)}>
      <div className="relative h-full overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_rgb(28_27_25/0.045)]" style={{ background: NOISE }}>
        {children}
      </div>
    </div>
  );
}

/** A thumbnail's message instead of a chart: 沒有資料, 無法執行. */
export function ThumbnailNote({ children }: { readonly children: ReactNode }) {
  return <div className="grid h-full place-items-center px-4 text-center text-11.5 text-faint">{children}</div>;
}

function useWidth<E extends HTMLElement>(): readonly [RefObject<E | null>, number] {
  const ref = useRef<E>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export interface ThumbnailLine {
  readonly key: string;
  readonly values: readonly (number | null)[];
  readonly color: string;
}

const LINE_HEIGHT = 110;
const PAD = { x: 10, top: 18, bottom: 16 };

/**
 * Lines on one shared scale from zero, a baseline and a dot at each line's end; a single line gets
 * a soft fill. No axes: the card under it carries the numbers.
 */
export function ThumbnailLines({ lines }: { readonly lines: readonly ThumbnailLine[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const length = Math.max(0, ...lines.map((line) => line.values.length));
  const max = Math.max(0, ...lines.flatMap((line) => line.values.map((value) => value ?? 0)));
  const left = PAD.x;
  const right = width - PAD.x;
  const baseline = LINE_HEIGHT - PAD.bottom;
  const x = (index: number) => (length < 2 ? right : left + ((right - left) * index) / (length - 1));
  const y = (value: number) => baseline - (max > 0 ? (value / max) * (baseline - PAD.top) : 0);
  return (
    <div ref={ref} className="flex h-full items-center">
      {width > 0 && length > 0 ? (
        <svg width={width} height={LINE_HEIGHT} viewBox={`0 0 ${width} ${LINE_HEIGHT}`} aria-hidden className="block overflow-visible">
          <line x1={left} x2={right} y1={baseline + 0.5} y2={baseline + 0.5} stroke="var(--color-line-3)" />
          {[...lines].reverse().map((line) => {
            const points = line.values.map((value, index) => [x(index), y(value ?? 0)] as const);
            const path = points.map(([px, py], index) => `${index ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
            const end = points[points.length - 1]!;
            return (
              <g key={line.key}>
                {lines.length === 1 && points.length > 1 ? (
                  <path d={`${path} L${end[0].toFixed(1)},${baseline} L${left},${baseline}Z`} fill={line.color} fillOpacity={0.1} />
                ) : null}
                <path d={path} fill="none" stroke={line.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                <circle cx={end[0]} cy={end[1]} r={3} fill={line.color} />
              </g>
            );
          })}
        </svg>
      ) : null}
    </div>
  );
}

export interface ThumbnailBar {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

/** Up to five labelled horizontal bars, longest first: a ranking at a glance. */
export function ThumbnailBars({ bars }: { readonly bars: readonly ThumbnailBar[] }) {
  const shown = bars.slice(0, 5);
  const max = Math.max(0, ...shown.map((bar) => bar.value));
  return (
    <div className="grid h-full content-center gap-[7px] py-2 pr-[22px] pl-[18px]">
      {shown.map((bar) => (
        <div key={bar.key} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2">
          <span className="truncate text-10.5 leading-[13px] font-medium text-mute">{bar.label}</span>
          <i className="block h-[13px] min-w-[3px] rounded-[3px]" style={{ width: `${max > 0 ? (bar.value / max) * 100 : 0}%`, background: bar.color }} />
        </div>
      ))}
    </div>
  );
}

/** One column per funnel step, filled from the bottom by its share of the first step. */
export function ThumbnailSteps({ values, color = "var(--color-brand)" }: { readonly values: readonly number[]; readonly color?: string }) {
  const first = values[0] ?? 0;
  return (
    <div className="flex h-full gap-[4.7%] px-[18px] pt-[22px] pb-[18px]">
      {values.map((value, index) => (
        <div key={index} className="relative flex-1 overflow-hidden rounded-[4px] bg-well-2">
          <i className="absolute inset-x-0 bottom-0 min-h-[3px] rounded-[4px]" style={{ height: `${first > 0 ? (value / first) * 100 : 0}%`, background: color }} />
        </div>
      ))}
    </div>
  );
}

/** A weekday by hour grid shaded by value: when visits happen, at a glance. */
export function ThumbnailHeatmap({ values }: { readonly values: readonly (readonly number[])[] }) {
  const max = Math.max(0, ...values.flat());
  return (
    <div className="grid h-full content-center gap-[2px] px-[18px] py-3" style={{ gridTemplateColumns: `repeat(${values[0]?.length ?? 0}, minmax(0, 1fr))` }}>
      {values.flatMap((row, weekday) => row.map((value, hour) => <i key={`${weekday}-${hour}`} className="h-[11px] rounded-[2px]" style={{ background: heatColor(max > 0 ? value / max : 0) }} />))}
    </div>
  );
}
