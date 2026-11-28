import { useEffect, useMemo, useState } from "react";

import { DEFAULT_OPTIONS, type WidgetData, type WidgetKind, type WidgetPayload } from "../../../embeds/types.js";

/**
 * The gallery's sample numbers: each card shows what its widget looks like before it is placed,
 * so a new site with no traffic still sees the effect. Dialogs show the site's real data.
 */
const HOUR_MS = 3_600_000;

function sample(kind: WidgetKind, now: Date): WidgetData {
  switch (kind) {
    case "online":
      return { visitors: 23 };
    case "pulse":
      return { total: 184, buckets: [4, 5, 4, 6, 5, 4, 7, 8, 6, 7, 9, 11, 9, 10, 12, 14, 11, 10, 8, 7, 9, 10, 8, 12, 13, 11, 9, 10, 12, 9] };
    case "map":
      return {
        world: true,
        countryCount: 23,
        countries: [
          { code: "TW", visitors: 520, share: 0.52 },
          { code: "JP", visitors: 140, share: 0.14 },
          { code: "US", visitors: 110, share: 0.11 },
          { code: "HK", visitors: 70, share: 0.07 },
          { code: "SG", visitors: 40, share: 0.04 },
          { code: "KR", visitors: 30, share: 0.03 },
          { code: "GB", visitors: 25, share: 0.025 },
          { code: "AU", visitors: 20, share: 0.02 },
        ],
        cities: [],
      };
    case "dashboard":
      return { currency: "TWD", values: { visitors: 9842, orders: 412, revenue: 86_000, conversion: 0.042, pageviews: 31_220 }, series: [210, 260, 240, 300, 280, 320, 310, 360, 340, 390, 370, 420, 400, 450] };
    case "feed":
      return {
        items: [
          { type: "purchase", at: new Date(now.getTime() - 2 * 60_000).toISOString(), city: "Taichung", product: "冬季香氛禮盒" },
          { type: "total", count: 38, product: "冬季香氛禮盒" },
          { type: "goal", at: new Date(now.getTime() - 5 * 60_000).toISOString(), city: "Taipei", goal: "訂閱電子報" },
          { type: "purchase", at: new Date(now.getTime() - 0.15 * HOUR_MS).toISOString(), city: "Kaohsiung", product: "木質調蠟燭" },
          { type: "goal", at: new Date(now.getTime() - 0.2 * HOUR_MS).toISOString(), city: "Tainan", goal: "預約體驗" },
          { type: "purchase", at: new Date(now.getTime() - 0.3 * HOUR_MS).toISOString(), city: "Hsinchu", product: "陶瓷擴香石" },
        ],
      };
    case "summary":
      return { total: 9842, city: "Taichung", source: "threads.net", hour: 22, page: "/products/winter-box", pageTitle: "冬季香氛禮盒" };
    case "heatmap": {
      let seed = 11;
      const random = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280);
      const days = Array.from({ length: 365 }, (_, index) => {
        const weekend = index % 7 >= 5 ? 1.25 : 1;
        return Math.round((60 + index * 0.35) * (0.4 + random() * 0.9) * weekend * (index > 200 && index < 214 ? 2.2 : 1));
      });
      const end = now.toISOString().slice(0, 10);
      return { total: days.reduce((sum, value) => sum + value, 0), end, days, peakWeekStart: new Date(now.getTime() - 155 * 24 * HOUR_MS).toISOString().slice(0, 10) };
    }
  }
}

export function samplePayload(kind: WidgetKind, site: { readonly name: string; readonly domain: string }, look: Pick<WidgetPayload, "accent" | "mark">, now: Date): WidgetPayload {
  return { kind, options: DEFAULT_OPTIONS[kind], data: sample(kind, now), site, accent: look.accent, mark: look.mark } as WidgetPayload;
}


/** Seconds between a live sample's steps. */
const STEP_MS: Partial<Record<WidgetKind, number>> = { online: 1600 };

/** The sample for a gallery card: the online count drifts like the real widget (the feed moves by itself). */
export function useLiveSample(kind: WidgetKind, site: WidgetPayload["site"], accent: string, mark: boolean): WidgetPayload {
  const base = useMemo(() => samplePayload(kind, site, { accent, mark }, new Date()), [kind, site, accent, mark]);
  const [step, setStep] = useState(0);
  useEffect(() => {
    const every = STEP_MS[kind];
    if (!every || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setStep((current) => current + 1), every);
    return () => window.clearInterval(timer);
  }, [kind]);
  if (step === 0) return base;
  const wave = (n: number) => Math.sin(n * 1.7) + Math.sin(n * 0.6);
  switch (base.kind) {
    case "online":
      return { ...base, data: { visitors: Math.max(12, Math.round(23 + wave(step) * 3)) } };
    default:
      return base;
  }
}
