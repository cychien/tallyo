import { describe, expect, it } from "vitest";

import { LOCALES } from "../../../i18n/index.js";
import { GROWTH_LOCALES } from "./blog";
import { LIVE_PAGE_PATHS, linksFor, UPCOMING_KEYS, upcomingSlug } from "./links";

describe("site links", () => {
  for (const locale of LOCALES) {
    const links = linksFor(locale);

    it(`menus link only written pages, never a placeholder or a #section (${locale})`, () => {
      const hrefs = links.menu.flatMap((group) => group.links.map((link) => link.href));
      expect(hrefs.length).toBeGreaterThan(0);
      for (const key of UPCOMING_KEYS) expect(hrefs).not.toContain(links.pages[key].href);
      for (const href of hrefs) expect(href).not.toContain("#");
      for (const group of links.menu) expect(group.links.length).toBeGreaterThan(0);
    });

    it(`gives every page of the site a trailing-slash address, so no link redirects (${locale})`, () => {
      for (const page of Object.values(links.pages)) expect(page.href).toMatch(/\/$/);
    });
  }

  it("links Growth 101 only in the languages it is written in", () => {
    for (const locale of LOCALES) expect(linksFor(locale).pages.growth.live).toBe(GROWTH_LOCALES.includes(locale));
    expect(LIVE_PAGE_PATHS).not.toContain("/growth/");
  });

  it("lists written pages for the sitemap and builds placeholders for the rest", () => {
    expect(LIVE_PAGE_PATHS).toEqual(expect.arrayContaining(["/features/", "/pricing/", "/blog/"]));
    expect(upcomingSlug("trends")).toBe("features/trends");
    expect(upcomingSlug("compare")).toBe("compare");
  });
});
