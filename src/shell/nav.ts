import {
  Bookmark01Icon,
  ChartHistogramIcon,
  FilterIcon,
  Home04Icon,
  Link01Icon,
  PieChartIcon,
  Pulse01Icon,
  SlidersHorizontalIcon,
  Target02Icon,
} from "@hugeicons/core-free-icons";

import type { IconData } from "../components/icon.js";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": { overview: "總覽", distribution: "數據分佈", sources: "來源分析", funnels: "漏斗分析", goals: "事件與目標", reports: "已存報表", links: "追蹤連結", live: "即時事件", settings: "網站設定" },
  en: { overview: "Overview", distribution: "Breakdown", sources: "Sources", funnels: "Funnels", goals: "Events & goals", reports: "Saved reports", links: "Tracked links", live: "Live events", settings: "Site settings" },
});

export const SITE_PAGES = [
  { to: "/sites/$siteId", label: m("overview"), icon: Home04Icon, exact: true },
  { to: "/sites/$siteId/distribution", label: m("distribution"), icon: PieChartIcon, exact: false },
  { to: "/sites/$siteId/sources", label: m("sources"), icon: ChartHistogramIcon, exact: false },
  { to: "/sites/$siteId/funnels", label: m("funnels"), icon: FilterIcon, exact: false },
  { to: "/sites/$siteId/goals", label: m("goals"), icon: Target02Icon, exact: false },
  { to: "/sites/$siteId/reports", label: m("reports"), icon: Bookmark01Icon, exact: false },
] as const satisfies readonly { readonly to: string; readonly label: string; readonly icon: IconData; readonly exact: boolean }[];

export const PROMOTION_PAGES = [
  { to: "/sites/$siteId/links", label: m("links"), icon: Link01Icon, exact: false },
] as const satisfies readonly { readonly to: string; readonly label: string; readonly icon: IconData; readonly exact: boolean }[];

export const LIVE_EVENTS = { to: "/sites/$siteId/live", label: m("live"), icon: Pulse01Icon } as const;

export const SITE_SETTINGS = { to: "/sites/$siteId/settings", label: m("settings"), icon: SlidersHorizontalIcon } as const;
