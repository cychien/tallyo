import { describe, expect, test } from "vitest";

import { closes, stretch } from "./sheet-gesture.js";

describe("sheet drag", () => {
  test("a sheet pulled up stretches less and less, like a rubber band", () => {
    expect([0, 24, 100, 400].map((distance) => Math.round(stretch(distance)))).toEqual([0, 17, 39, 69]);
  });

  test("a sheet closes when pulled down far enough or flicked down, and springs back otherwise", () => {
    expect(closes(150, 0, 600)).toBe(true);
    expect(closes(100, 0, 300)).toBe(true);
    expect(closes(100, 0, 600)).toBe(false);
    expect(closes(40, 0.8, 600)).toBe(true);
    expect(closes(10, 0.8, 600)).toBe(false);
  });
});
