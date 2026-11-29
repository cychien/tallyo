import { messages, t } from "../../i18n/index.js";
import { useLinkLabels } from "../links/labels.js";
import type { FilterSearch } from "../report/search.js";
import { dimensionLabel, filterValueText } from "../report/toolbar.js";
import type { CompareGroup } from "./search.js";

const m = messages({
  "zh-TW": { none: "(無)", conditions: "{n} 個條件" },
  "zh-CN": { none: "（无）", conditions: "{n} 个条件" },
  en: { none: "(none)", conditions: { one: "{n} condition", other: "{n} conditions" } },
});

/** How a group reads: its title, and what it is made of when the title does not say. */
export interface GroupText {
  readonly title: string;
  /** The dimension a lone value is of (渠道, utm_campaign), or the conditions behind a name. */
  readonly detail: string | null;
  /** 2 個條件, for a group of several. */
  readonly count: string | null;
}

/** Turns ranked values and compared groups into the words a person reads, links by their names. */
export function useGroupText(siteId: string) {
  const linkLabel = useLinkLabels(siteId, true);
  const valueText = (dimension: FilterSearch["dimension"], value: string): string => {
    if (value === "") return linkLabel(dimension, value) ?? m("none");
    return linkLabel(dimension, value) ?? filterValueText(dimension, value);
  };
  const conditionText = (filter: FilterSearch): string =>
    `${dimensionLabel(filter.dimension)} ${t(`op.${filter.op}`)} ${filter.values.map((value) => valueText(filter.dimension, value)).join("、")}`;
  const groupText = (group: CompareGroup): GroupText => {
    const lone = group.filters.length === 1 && group.filters[0]!.op === "is" && group.filters[0]!.values.length === 1 ? group.filters[0]! : null;
    const count = group.filters.length > 1 ? m("conditions", { n: group.filters.length }) : null;
    if (group.name) return { title: group.name, detail: group.filters.map(conditionText).join(" · "), count };
    if (lone) return { title: valueText(lone.dimension, lone.values[0]!), detail: dimensionLabel(lone.dimension), count: null };
    return { title: group.filters.map(conditionText).join(" · "), detail: null, count: null };
  };
  return { valueText, conditionText, groupText };
}
