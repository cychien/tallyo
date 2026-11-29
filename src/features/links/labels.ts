import { useActionQuery } from "@parlor/client/react";

import { messages } from "../../i18n/index.js";
import type { FilterSearch } from "../report/search.js";

const m = messages({
  "zh-TW": { fromLink: "來自短連結", hasTag: "有標籤", noTag: "(無標籤)", notLink: "(不是短連結)", deletedLink: "(已刪除的短連結)" },
  "zh-CN": { fromLink: "来自短链接", hasTag: "有标签", noTag: "（无标签）", notLink: "（不是短链接）", deletedLink: "（已删除的短链接）" },
  en: { fromLink: "From a short link", hasTag: "Has a tag", noTag: "(no tag)", notLink: "(not a short link)", deletedLink: "(deleted short link)" },
});

const LINK_DIMENSIONS = new Set(["link", "link_tag"]);

export function isLinkFilterDimension(dimension: FilterSearch["dimension"]): dimension is "link" | "link_tag" {
  return typeof dimension === "string" && LINK_DIMENSIONS.has(dimension);
}

/** What a filter on a link dimension with `is_not ['']` keeps, in words. */
export const ANY_LINK_VALUE: Record<"link" | "link_tag", string> = { link: m("fromLink"), link_tag: m("hasTag") };

/**
 * Names for link dimension values, which are a link's id or a tag: read from the site's links,
 * archived ones included (their visits still count), only while `enabled`, so pages without a link
 * filter fetch nothing. An id no link has any more is a deleted link's.
 */
export function useLinkLabels(siteId: string, enabled: boolean): (dimension: FilterSearch["dimension"], value: string) => string | undefined {
  const live = useActionQuery("listLinks", { siteId }, { enabled });
  const archived = useActionQuery("listLinks", { siteId, archived: true }, { enabled });
  return (dimension, value) => {
    if (!isLinkFilterDimension(dimension) || !live.data || !archived.data) return undefined;
    if (value === "") return dimension === "link_tag" ? m("noTag") : m("notLink");
    if (dimension !== "link") return value;
    return [...live.data.links, ...archived.data.links].find((link) => link.id === value)?.name ?? m("deletedLink");
  };
}
