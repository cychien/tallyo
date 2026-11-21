import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LIVE_TAG, liveAnnouncer } from "./live.js";

const rows = [
  { id: "site-a", scope: "org:o1", chId: 1 },
  { id: "site-b", scope: "org:o2", chId: 2 },
];

describe("liveAnnouncer", () => {
  let announced: [string, unknown][];
  let asked: number[][];
  let live: ReturnType<typeof liveAnnouncer>;

  beforeEach(() => {
    vi.useFakeTimers();
    announced = [];
    asked = [];
    vi.setSystemTime(1_000_000);
    live = liveAnnouncer({
      sitesOf: async (chIds) => {
        asked.push([...chIds]);
        return rows.filter((row) => chIds.includes(row.chId));
      },
      announce: async (scope, tags) => {
        announced.push([scope, tags]);
      },
      everyMs: 2000,
    });
  });
  afterEach(() => vi.useRealTimers());

  it("tells each site's org that the site has new events", async () => {
    await live.fresh([1, 2, 1]);
    expect(announced).toEqual([
      ["org:o1", [[LIVE_TAG, "site-a"]]],
      ["org:o2", [[LIVE_TAG, "site-b"]]],
    ]);
  });

  it("announces a busy site once per window, and the batch inside it at the window's end", async () => {
    await live.fresh([1]);
    await vi.advanceTimersByTimeAsync(500);
    let settled = false;
    const second = live.fresh([1]).then(() => void (settled = true));
    await vi.advanceTimersByTimeAsync(500);
    const third = live.fresh([1]);
    expect(announced).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(announced).toHaveLength(1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([second, third]);
    expect(announced).toHaveLength(2);
    expect(asked).toEqual([[1], [1]]);
  });

  it("announces again at once after a quiet window", async () => {
    await live.fresh([2]);
    await vi.advanceTimersByTimeAsync(2000);
    await live.fresh([2]);
    expect(announced).toHaveLength(2);
  });
});
