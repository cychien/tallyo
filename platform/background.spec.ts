import { describe, expect, test, vi } from "vitest";

import { platform, settleBackground } from "./index.js";
import { workerRuntime } from "./runtime.js";

describe("work handed to background", () => {
  test("is waited for by settle, including the work it starts and work that fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ended: string[] = [];
    let finish!: () => void;
    platform().background(
      new Promise<void>((resolve) => (finish = resolve)).then(() => {
        ended.push("first");
        platform().background(Promise.resolve().then(() => void ended.push("started by first")));
      }),
    );
    platform().background(Promise.reject(new Error("refused")));
    let settled = false;
    const settling = settleBackground().then(() => (settled = true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(settled).toBe(false);
    finish();
    await settling;
    expect(ended).toEqual(["first", "started by first"]);
    // Outside Workers the node runtime takes each hand-off (platform/runtime.ts), so nothing reports `waitUntil` missing.
    await workerRuntime();
    expect(logged).not.toHaveBeenCalled();
  });
});
