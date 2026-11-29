import { useEffect, useMemo, useState } from "react";

import { DEFAULT_OPTIONS, type WidgetData, type WidgetKind, type WidgetPayload } from "../../../embeds/types.js";
import type { Locale } from "../../../i18n/index.js";
import { locale } from "../../i18n/index.js";

/**
 * The gallery's sample numbers: each card shows what its widget looks like before it is placed,
 * so a new site with no traffic still sees the effect. Dialogs show the site's real data.
 */
const HOUR_MS = 3_600_000;

interface LocalSample {
  readonly countries: readonly { readonly code: string; readonly visitors: number; readonly share: number }[];
  readonly currency: string;
  readonly revenue: number;
  readonly cities: readonly [string, string, string, string, string];
  readonly products: readonly [string, string, string];
  readonly goals: readonly [string, string];
  readonly source: string;
}

/** Cities are stored as the widget receives them: Taiwan's in English (the widget names them per locale), the rest as the reader writes them. */
const LOCAL: Readonly<Record<Locale, LocalSample>> = {
  "zh-TW": {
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
    currency: "TWD",
    revenue: 86_000,
    cities: ["Taichung", "Taipei", "Kaohsiung", "Tainan", "Hsinchu"],
    products: ["冬季香氛禮盒", "木質調蠟燭", "陶瓷擴香石"],
    goals: ["訂閱電子報", "預約體驗"],
    source: "threads.net",
  },
  "zh-CN": {
    countries: [
      { code: "CN", visitors: 560, share: 0.56 },
      { code: "HK", visitors: 110, share: 0.11 },
      { code: "US", visitors: 90, share: 0.09 },
      { code: "SG", visitors: 60, share: 0.06 },
      { code: "JP", visitors: 50, share: 0.05 },
      { code: "MY", visitors: 35, share: 0.035 },
      { code: "AU", visitors: 25, share: 0.025 },
      { code: "GB", visitors: 20, share: 0.02 },
    ],
    currency: "CNY",
    revenue: 18_600,
    cities: ["上海", "北京", "深圳", "杭州", "成都"],
    products: ["冬季香氛礼盒", "木质调香薰蜡烛", "陶瓷扩香石"],
    goals: ["订阅邮件", "预约体验"],
    source: "xiaohongshu.com",
  },
  en: {
    countries: [
      { code: "US", visitors: 480, share: 0.48 },
      { code: "GB", visitors: 140, share: 0.14 },
      { code: "CA", visitors: 110, share: 0.11 },
      { code: "AU", visitors: 70, share: 0.07 },
      { code: "DE", visitors: 50, share: 0.05 },
      { code: "FR", visitors: 35, share: 0.035 },
      { code: "IN", visitors: 30, share: 0.03 },
      { code: "SG", visitors: 20, share: 0.02 },
    ],
    currency: "USD",
    revenue: 2_800,
    cities: ["New York", "London", "Toronto", "Sydney", "Los Angeles"],
    products: ["Winter Scent Gift Box", "Cedarwood Candle", "Ceramic Diffuser Stone"],
    goals: ["Newsletter signup", "Book a workshop"],
    source: "instagram.com",
  },
};

function sample(kind: WidgetKind, now: Date): WidgetData {
  const local = LOCAL[locale];
  const [box, candle, stone] = local.products;
  switch (kind) {
    case "online":
      return { visitors: 23 };
    case "pulse":
      return { total: 184, buckets: [4, 5, 4, 6, 5, 4, 7, 8, 6, 7, 9, 11, 9, 10, 12, 14, 11, 10, 8, 7, 9, 10, 8, 12, 13, 11, 9, 10, 12, 9] };
    case "map":
      return { world: true, countryCount: 23, countries: local.countries, cities: [] };
    case "dashboard":
      return { currency: local.currency, values: { visitors: 9842, orders: 412, revenue: local.revenue, conversion: 0.042, pageviews: 31_220 }, series: [210, 260, 240, 300, 280, 320, 310, 360, 340, 390, 370, 420, 400, 450] };
    case "feed":
      return {
        items: [
          { type: "purchase", at: new Date(now.getTime() - 2 * 60_000).toISOString(), city: local.cities[0], product: box },
          { type: "total", count: 38, product: box },
          { type: "goal", at: new Date(now.getTime() - 5 * 60_000).toISOString(), city: local.cities[1], goal: local.goals[0] },
          { type: "purchase", at: new Date(now.getTime() - 0.15 * HOUR_MS).toISOString(), city: local.cities[2], product: candle },
          { type: "goal", at: new Date(now.getTime() - 0.2 * HOUR_MS).toISOString(), city: local.cities[3], goal: local.goals[1] },
          { type: "purchase", at: new Date(now.getTime() - 0.3 * HOUR_MS).toISOString(), city: local.cities[4], product: stone },
        ],
      };
    case "summary":
      return { total: 9842, city: local.cities[0], source: local.source, hour: 22, page: "/products/winter-box", pageTitle: box };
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
