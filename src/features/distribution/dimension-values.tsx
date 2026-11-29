import { Globe02Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import type { DimensionName } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { ClientIcon, clientValueText, isClientDimension } from "../../lib/clients.js";
import { countryName, flagEmoji } from "../../lib/countries.js";

const m = messages({ "zh-TW": { unknown: "未知", none: "(無)" }, "zh-CN": { unknown: "未知", none: "（无）" }, en: { unknown: "Unknown", none: "(none)" } });

function Flag({ code }: { readonly code: string }) {
  const flag = flagEmoji(code);
  return flag ? <span aria-hidden>{flag}</span> : <Icon icon={Globe02Icon} size={14} />;
}

/** How a ranking value reads in a bar row: its label, and for a place the flag of its country (`country` for a city), for a browser, OS or device its mark. */
export function describeValue(dimension: DimensionName, value: string, country?: string): { readonly label: ReactNode; readonly text: string; readonly icon: ReactNode } {
  if (dimension === "country") {
    const name = countryName(value);
    return { label: name, text: name, icon: <Flag code={value} /> };
  }
  if (dimension === "region") {
    return { label: value || <Empty />, text: value || m("unknown"), icon: <Flag code={value.slice(0, 2)} /> };
  }
  if (dimension === "city") {
    return { label: value || <Empty />, text: value || m("unknown"), icon: <Flag code={country ?? ""} /> };
  }
  if (isClientDimension(dimension)) {
    const text = clientValueText(dimension, value);
    return { label: value ? text : <span className="text-faint">{text}</span>, text, icon: <ClientIcon dimension={dimension} value={value} /> };
  }
  return { label: value || <Empty />, text: value || m("none"), icon: null };
}

function Empty() {
  return <span className="text-faint">{m("none")}</span>;
}
