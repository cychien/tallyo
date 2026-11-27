import { describe, expect, test } from "vitest";

import { cardSpans } from "./gallery.js";

// The gallery: online, pulse, map, dashboard (wide), feed, summary, heatmap (wide).
const WIDE = [false, false, false, true, false, false, true];

describe("cardSpans", () => {
  test("three columns fill every row as they are", () => {
    expect(cardSpans(WIDE, 3)).toEqual([1, 1, 1, 2, 1, 1, 2]);
  });

  test("with two columns, a card alone before a wide one grows to fill its row", () => {
    expect(cardSpans(WIDE, 2)).toEqual([1, 1, 2, 2, 1, 1, 2]);
  });

  test("one column puts every card on its own row", () => {
    expect(cardSpans(WIDE, 1)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });

  test("a last row left short is filled by its last card", () => {
    expect(cardSpans([false, false, false, false], 3)).toEqual([1, 1, 1, 3]);
  });
});
