import { useActionQuery } from "@parlor/client/react";

import { messages } from "../../i18n/index.js";
import type { FilterSearch } from "../report/search.js";

const m = messages({
  "zh-TW": { fromLink: "來自追蹤連結", hasOwner: "有對象", hasTag: "有標籤", noOwner: "(無對象)", noTag: "(無標籤)", notLink: "(不是追蹤連結)" },
  en: { fromLink: "From a tracked link", hasOwner: "Has a partner", hasTag: "Has a tag", noOwner: "(no partner)", noTag: "(no tag)", notLink: "(not a tracked link)" },
});

const LINK_DIMENSIONS = new Set(["link", "link_owner", "link_tag"]);

export function isLinkFilterDimension(dimension: FilterSearch["dimension"]): dimension is "link" | "link_owner" | "link_tag" {
  return typeof dimension === "string" && LINK_DIMENSIONS.has(dimension);
}

/** What a filter on a link dimension with `is_not ['']` keeps, in words. */
export const ANY_LINK_VALUE: Record<"link" | "link_owner" | "link_tag", string> = { link: m("fromLink"), link_owner: m("hasOwner"), link_tag: m("hasTag") };

/**
 * Names for link dimension values, which are ids (a link's, an owner's) or tags: read from the site's
 * links only while `enabled`, so pages without a link filter fetch nothing.
 */
export function useLinkLabels(siteId: string, enabled: boolean): (dimension: FilterSearch["dimension"], value: string) => string | undefined {
  const list = useActionQuery("listLinks", { siteId }, { enabled });
  return (dimension, value) => {
    if (!isLinkFilterDimension(dimension) || !list.data) return undefined;
    if (value === "") return dimension === "link_owner" ? m("noOwner") : dimension === "link_tag" ? m("noTag") : m("notLink");
    if (dimension === "link") return list.data.links.find((link) => link.id === value)?.name;
    if (dimension === "link_owner") return list.data.owners.find((owner) => owner.id === value)?.name;
    return value;
  };
}
