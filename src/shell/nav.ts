import {
  Bookmark01Icon,
  ChartHistogramIcon,
  FilterIcon,
  Home04Icon,
  Megaphone01Icon,
  PieChartIcon,
  Pulse01Icon,
  Share08Icon,
  SlidersHorizontalIcon,
  Target02Icon,
  Unlink04Icon,
  UserMultipleIcon,
} from "@hugeicons/core-free-icons";

import type { IconData } from "../components/icon.js";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": {
    overview: "總覽",
    links: "短連結產生器",
    utm: "UTM 產生器",
    share: "分享與嵌入",
    distribution: "數據分佈",
    visitors: "訪客歷程",
    sources: "來源分析",
    funnels: "漏斗分析",
    goals: "事件與目標",
    reports: "已存報表",
    live: "即時事件",
    settings: "網站設定",
    groupTools: "工具",
    groupAnalytics: "分析",
    groupSite: "網站",
  },
  "zh-CN": {
    overview: "概览",
    links: "短链接生成器",
    utm: "UTM 生成器",
    share: "分享与嵌入",
    distribution: "数据分布",
    visitors: "访客历程",
    sources: "来源分析",
    funnels: "漏斗分析",
    goals: "事件与目标",
    reports: "已保存报表",
    live: "实时事件",
    settings: "网站设置",
    groupTools: "工具",
    groupAnalytics: "分析",
    groupSite: "网站",
  },
  en: {
    overview: "Overview",
    links: "Short links",
    utm: "UTM builder",
    share: "Share & embed",
    distribution: "Breakdown",
    visitors: "Visitor journeys",
    sources: "Sources",
    funnels: "Funnels",
    goals: "Events & goals",
    reports: "Saved reports",
    live: "Live events",
    settings: "Site settings",
    groupTools: "Tools",
    groupAnalytics: "Analytics",
    groupSite: "Site",
  },
});

export interface NavPage {
  readonly to: string;
  readonly label: string;
  readonly icon: IconData;
  readonly exact: boolean;
  /** Shown to admins only. */
  readonly admin?: boolean;
}

export interface NavGroup {
  readonly key: "overview" | "analytics" | "tools" | "site";
  /** Null for 總覽, which stands alone above the groups. */
  readonly label: string | null;
  readonly pages: readonly NavPage[];
}

export const REPORTS_PAGE = "/sites/$siteId/reports";

/** The site pages in the sidebar's order: the overview, then analysing, the growth tools and the site itself. */
export const NAV_GROUPS: readonly NavGroup[] = [
  { key: "overview", label: null, pages: [{ to: "/sites/$siteId", label: m("overview"), icon: Home04Icon, exact: true }] },
  {
    key: "analytics",
    label: m("groupAnalytics"),
    pages: [
      { to: "/sites/$siteId/distribution", label: m("distribution"), icon: PieChartIcon, exact: false },
      { to: "/sites/$siteId/visitors", label: m("visitors"), icon: UserMultipleIcon, exact: false },
      { to: "/sites/$siteId/sources", label: m("sources"), icon: ChartHistogramIcon, exact: false },
      { to: "/sites/$siteId/funnels", label: m("funnels"), icon: FilterIcon, exact: false },
      { to: "/sites/$siteId/goals", label: m("goals"), icon: Target02Icon, exact: false },
      { to: REPORTS_PAGE, label: m("reports"), icon: Bookmark01Icon, exact: false },
    ],
  },
  {
    key: "tools",
    label: m("groupTools"),
    pages: [
      { to: "/sites/$siteId/utm", label: m("utm"), icon: Megaphone01Icon, exact: false },
      { to: "/sites/$siteId/links", label: m("links"), icon: Unlink04Icon, exact: false },
      { to: "/sites/$siteId/share", label: m("share"), icon: Share08Icon, exact: false },
    ],
  },
  {
    key: "site",
    label: m("groupSite"),
    pages: [
      { to: "/sites/$siteId/live", label: m("live"), icon: Pulse01Icon, exact: false },
      { to: "/sites/$siteId/settings", label: m("settings"), icon: SlidersHorizontalIcon, exact: false, admin: true },
    ],
  },
];
