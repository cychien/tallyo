import { useActionQuery } from "@parlor/client/react";

import { messages } from "../../i18n/index.js";
import type { FilterSearch } from "../report/search.js";

const m = messages({
  "zh-TW": { fromLink: "來自短連結", hasTag: "有標籤", noTag: "(無標籤)", notLink: "(不是短連結)" },
  en: { fromLink: "From a short link", hasTag: "Has a tag", noTag: "(no tag)", notLink: "(not a short link)" },
});

const LINK_DIMENSIONS = new Set(["link", "link_tag"]);

export function isLinkFilterDimension(dimension: FilterSearch["dimension"]): dimension is "link" | "link_tag" {
  return typeof dimension === "string" && LINK_DIMENSIONS.has(dimension);
}

/** What a filter on a link dimension with `is_not ['']` keeps, in words. */
export const ANY_LINK_VALUE: Record<"link" | "link_tag", string> = { link: m("fromLink"), link_tag: m("hasTag") };

/**
 * Names for link dimension values, which are a link's id or a tag: read from the site's links only
 * while `enabled`, so pages without a link filter fetch nothing.
 */
export function useLinkLabels(siteId: string, enabled: boolean): (dimension: FilterSearch["dimension"], value: string) => string | undefined {
  const list = useActionQuery("listLinks", { siteId }, { enabled });
  return (dimension, value) => {
    if (!isLinkFilterDimension(dimension) || !list.data) return undefined;
    if (value === "") return dimension === "link_tag" ? m("noTag") : m("notLink");
    if (dimension === "link") return list.data.links.find((link) => link.id === value)?.name ?? undefined;
    return value;
  };
}
