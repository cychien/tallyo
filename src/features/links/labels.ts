import { useActionQuery } from "@parlor/client/react";

import type { FilterSearch } from "../report/search.js";

const LINK_DIMENSIONS = new Set(["link", "link_owner", "link_tag"]);

export function isLinkFilterDimension(dimension: FilterSearch["dimension"]): dimension is "link" | "link_owner" | "link_tag" {
  return typeof dimension === "string" && LINK_DIMENSIONS.has(dimension);
}

/** What a filter on a link dimension with `is_not ['']` keeps, in words. */
export const ANY_LINK_VALUE: Record<"link" | "link_owner" | "link_tag", string> = { link: "來自追蹤連結", link_owner: "有對象", link_tag: "有標籤" };

/**
 * Names for link dimension values, which are ids (a link's, an owner's) or tags: read from the site's
 * links only while `enabled`, so pages without a link filter fetch nothing.
 */
export function useLinkLabels(siteId: string, enabled: boolean): (dimension: FilterSearch["dimension"], value: string) => string | undefined {
  const list = useActionQuery("listLinks", { siteId }, { enabled });
  return (dimension, value) => {
    if (!isLinkFilterDimension(dimension) || !list.data) return undefined;
    if (value === "") return dimension === "link_owner" ? "(無對象)" : dimension === "link_tag" ? "(無標籤)" : "(不是追蹤連結)";
    if (dimension === "link") return list.data.links.find((link) => link.id === value)?.name;
    if (dimension === "link_owner") return list.data.owners.find((owner) => owner.id === value)?.name;
    return value;
  };
}
