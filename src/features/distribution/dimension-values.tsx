import {
  AiChat02Icon,
  ArrowUpRight01Icon,
  File01Icon,
  FlashIcon,
  Globe02Icon,
  HelpCircleIcon,
  Layers01Icon,
  Link01Icon,
  Location01Icon,
  Login03Icon,
  Mail01Icon,
  Megaphone01Icon,
  Megaphone02Icon,
  Message01Icon,
  Notification01Icon,
  Search01Icon,
  Share08Icon,
  ShoppingBag01Icon,
  Tag01Icon,
  UserGroupIcon,
  Video01Icon,
} from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import type { DimensionName } from "../../../analytics/index.js";
import { Icon, type IconData } from "../../components/icon.js";
import { countryName, flagEmoji } from "../../lib/countries.js";

const CHANNEL_ICONS: Readonly<Record<string, IconData>> = {
  "Organic Search": Search01Icon,
  "Paid Search": Search01Icon,
  Direct: Link01Icon,
  "Paid Social": Megaphone01Icon,
  "Organic Social": Share08Icon,
  Email: Mail01Icon,
  Referral: ArrowUpRight01Icon,
  AI: AiChat02Icon,
  "Organic Video": Video01Icon,
  "Paid Video": Video01Icon,
  "Organic Shopping": ShoppingBag01Icon,
  "Paid Shopping": ShoppingBag01Icon,
  Display: Layers01Icon,
  Affiliates: UserGroupIcon,
  SMS: Message01Icon,
  "Mobile Push": Notification01Icon,
  "Cross-network": Megaphone02Icon,
  "Paid Other": Megaphone02Icon,
  Unassigned: HelpCircleIcon,
};

const DIMENSION_ICONS: Partial<Readonly<Record<DimensionName, IconData>>> = {
  referrer: Globe02Icon,
  hostname: Globe02Icon,
  campaign: Megaphone02Icon,
  utm_source: Tag01Icon,
  utm_medium: Tag01Icon,
  utm_content: Tag01Icon,
  utm_term: Tag01Icon,
  search_keyword: Search01Icon,
  page: File01Icon,
  landing_page: Login03Icon,
  city: Location01Icon,
  event: FlashIcon,
};

function Flag({ code }: { readonly code: string }) {
  const flag = flagEmoji(code);
  return flag ? <span aria-hidden>{flag}</span> : <Icon icon={Globe02Icon} size={14} />;
}

/** How a ranking value reads in a bar row: its label and the icon before it. */
export function describeValue(dimension: DimensionName, value: string): { readonly label: ReactNode; readonly text: string; readonly icon: ReactNode } {
  if (dimension === "country") {
    const name = countryName(value);
    return { label: name, text: name, icon: <Flag code={value} /> };
  }
  if (dimension === "region") {
    return { label: value || <Empty />, text: value || "未知", icon: <Flag code={value.slice(0, 2)} /> };
  }
  const iconData = dimension === "channel" ? (CHANNEL_ICONS[value] ?? HelpCircleIcon) : (DIMENSION_ICONS[dimension] ?? Tag01Icon);
  return { label: value || <Empty />, text: value || "（無）", icon: <Icon icon={iconData} size={14} /> };
}

function Empty() {
  return <span className="text-faint">（無）</span>;
}
