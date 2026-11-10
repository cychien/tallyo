import { describe, expect, test } from "vitest";

import { ClickHouseUnavailable } from "../clickhouse/http.js";
import { retryWhileBusy } from "./clickhouse.js";
import { createGate } from "./gate.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

describe("gate", () => {
  test("runs at most `limit` tasks at once and starts the rest in arrival order", async () => {
    const gate = createGate(2);
    const blockers = Array.from({ length: 5 }, deferred);
    const started: number[] = [];
    let running = 0;
    let peak = 0;
    const done = blockers.map((blocker, index) =>
      gate.run(async () => {
        started.push(index);
        running += 1;
        peak = Math.max(peak, running);
        await blocker.promise;
        running -= 1;
        return index;
      }),
    );
    await Promise.resolve();
    expect(started).toEqual([0, 1]);
    blockers[1]!.resolve();
    await done[1];
    await Promise.resolve();
    expect(started).toEqual([0, 1, 2]);
    for (const blocker of blockers) blocker.resolve();
    expect(await Promise.all(done)).toEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(2);
  });

  test("a newcomer cannot take a slot handed to a waiting task", async () => {
    const gate = createGate(1);
    const first = deferred();
    const order: string[] = [];
    const a = gate.run(async () => {
      await first.promise;
      order.push("a");
    });
    const b = gate.run(async () => order.push("b"));
    first.resolve();
    await a;
    const c = gate.run(async () => order.push("c"));
    await Promise.all([b, c]);
    expect(order).toEqual(["a", "b", "c"]);
  });

  test("a waiting task whose caller gives up leaves the queue", async () => {
    const gate = createGate(1);
    const first = deferred();
    const busy = gate.run(() => first.promise);
    const controller = new AbortController();
    let ran = false;
    const waiting = gate.run(async () => {
      ran = true;
    }, controller.signal);
    controller.abort(new Error("left the page"));
    await expect(waiting).rejects.toThrow("left the page");
    first.resolve();
    await busy;
    await gate.run(async () => {});
    expect(ran).toBe(false);
  });
});

describe("retry while busy", () => {
  const busy = () => new ClickHouseUnavailable("ClickHouse 500: Code: 202. DB::Exception: Too many simultaneous queries for user tallyo_analytics. (TOO_MANY_SIMULTANEOUS_QUERIES)");
  const noSleep = async () => {};

  test("retries a busy server and returns the answer once a slot frees", async () => {
    let calls = 0;
    const result = await retryWhileBusy(async () => {
      calls += 1;
      if (calls < 3) throw busy();
      return "rows";
    }, undefined, noSleep);
    expect(result).toBe("rows");
    expect(calls).toBe(3);
  });

  test("gives up after a few tries, and never retries other errors", async () => {
    let calls = 0;
    await expect(retryWhileBusy(async () => { calls += 1; throw busy(); }, undefined, noSleep)).rejects.toThrow("Code: 202");
    expect(calls).toBe(4);
    let other = 0;
    await expect(retryWhileBusy(async () => { other += 1; throw new ClickHouseUnavailable("ClickHouse 500: Code: 241. Memory limit"); }, undefined, noSleep)).rejects.toThrow("241");
    expect(other).toBe(1);
  });
});
