import { expect, test } from "vitest";

import type { LinkSummary } from "../../../actions/links.js";
import { matchesSearch, parseSearch, type SearchKey, suggestionsFor } from "./search.js";

const VALUES: { readonly [K in SearchKey]: readonly string[] } = {
  source: ["instagram", "facebook", "newsletter"],
  medium: ["social", "email"],
  campaign: ["winter_sale", "double_11"],
  content: [],
  term: [],
  tag: ["Mia", "雙 11"],
};

function link(overrides: Partial<LinkSummary>): LinkSummary {
  return {
    id: "lnk_1" as LinkSummary["id"],
    name: null,
    code: null,
    shortUrl: null,
    destination: "https://shop.tw/",
    url: "https://shop.tw/?utm_source=instagram&utm_medium=social&utm_campaign=winter_sale",
    tags: ["Mia"],
    utm: { source: "instagram", medium: "social", campaign: "winter_sale" },
    createdAt: "",
    savedAt: "",
    savedBy: null,
    archivedAt: null,
    blocked: null,
    ...overrides,
  };
}

test("a query reads as keyed tokens and free text, quotes keeping a value with spaces whole", () => {
  expect(parseSearch('campaign:winter_sale tag:"雙 11"  mia  nope:x')).toEqual([
    { key: "campaign", value: "winter_sale" },
    { key: "tag", value: "雙 11" },
    { key: null, value: "mia" },
    { key: null, value: "nope:x" },
  ]);
});

test("every token must match: keyed ones the field exactly in any case, free text anywhere", () => {
  const mia = link({});
  expect(matchesSearch(mia, parseSearch("campaign:WINTER_SALE tag:mia"))).toBe(true);
  expect(matchesSearch(mia, parseSearch("campaign:winter"))).toBe(false);
  expect(matchesSearch(mia, parseSearch("source:instagram medium:email"))).toBe(false);
  expect(matchesSearch(mia, parseSearch("shop.tw campaign:"))).toBe(true);
});

test("the word being typed is offered keys first, then that key's values as soon as it names one, each with the query it makes", () => {
  expect(suggestionsFor("", VALUES).map((item) => item.query)).toEqual(["source:", "medium:", "campaign:", "tag:"]);
  expect(suggestionsFor("ca", VALUES).map((item) => item.query)).toEqual(["campaign:"]);
  expect(suggestionsFor("Campaign", VALUES).map((item) => item.query)).toEqual(["campaign:winter_sale ", "campaign:double_11 "]);
  expect(suggestionsFor("source:instagram camp", VALUES).map((item) => item.query)).toEqual(["source:instagram campaign:"]);
  expect(suggestionsFor("campaign:", VALUES).map((item) => item.query)).toEqual(["campaign:winter_sale ", "campaign:double_11 "]);
  expect(suggestionsFor("campaign:dou", VALUES).map((item) => item.query)).toEqual(["campaign:double_11 "]);
  expect(suggestionsFor("tag:", VALUES).map((item) => item.query)).toEqual(["tag:Mia ", 'tag:"雙 11" ']);
  expect(suggestionsFor("campaign:double_11", VALUES)).toEqual([]);
});
