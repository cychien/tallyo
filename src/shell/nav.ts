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
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

import type { IconData } from "../components/icon.js";

export const SITE_PAGES = [
  { to: "/sites/$siteId", label: "總覽", icon: Home04Icon, exact: true },
  { to: "/sites/$siteId/distribution", label: "數據分佈", icon: PieChartIcon, exact: false },
  { to: "/sites/$siteId/sources", label: "來源分析", icon: ChartHistogramIcon, exact: false },
  { to: "/sites/$siteId/funnels", label: "漏斗分析", icon: FilterIcon, exact: false },
  { to: "/sites/$siteId/goals", label: "事件與目標", icon: Target02Icon, exact: false },
  { to: "/sites/$siteId/reports", label: "已存報表", icon: Bookmark01Icon, exact: false },
] as const satisfies readonly { readonly to: string; readonly label: string; readonly icon: IconData; readonly exact: boolean }[];

export const PROMOTION_PAGES = [
  { to: "/sites/$siteId/links", label: "追蹤連結", icon: Link01Icon, exact: false },
] as const satisfies readonly { readonly to: string; readonly label: string; readonly icon: IconData; readonly exact: boolean }[];

export const COMING_SOON = [{ label: "聯盟夥伴", icon: UserGroupIcon }] as const;

export const LIVE_EVENTS = { to: "/sites/$siteId/live", label: "即時事件", icon: Pulse01Icon } as const;

export const SITE_SETTINGS = { to: "/sites/$siteId/settings", label: "網站設定", icon: SlidersHorizontalIcon } as const;

export const HELP_URL = "https://gettallyo.com/docs";
