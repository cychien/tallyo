import { describe, expect, it } from "vitest";

import { leadingText } from "./model.js";

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

describe("leadingText", () => {
  it("names the highest value, or the lowest when lower is better", () => {
    expect(leadingText([0.02, 0.05, null], percent, false)).toBe("5.0%");
    expect(leadingText([0.3, 0.12, 0.4], percent, true)).toBe("12.0%");
  });

  it("singles nothing out when every value reads the same, even if they differ underneath", () => {
    expect(leadingText([0, 0.00046, 0], percent, true)).toBeNull();
    expect(leadingText([0, 0.00046, 0.02], percent, true)).toBe("0.0%");
  });

  it("needs two values to compare", () => {
    expect(leadingText([0.5, null], percent, false)).toBeNull();
  });
});
