import { describe, expect, test } from "vitest";

import { loadWorkerRuntime, nodeRuntime, workerRuntime } from "./runtime.js";

const unsupportedScheme = () =>
  Promise.reject(Object.assign(new Error("Only URLs with a scheme in: file, data, and node are supported by the default ESM loader. Received protocol 'cloudflare:'"), { code: "ERR_UNSUPPORTED_ESM_URL_SCHEME" }));

describe("without cloudflare:workers", () => {
  test("the node adapters stand in", async () => {
    const runtime = await loadWorkerRuntime(unsupportedScheme);
    expect(runtime.kind).toBe("node");
  });

  test("the node EDGE_CONFIG keeps site configs in memory", async () => {
    const store = new Map<string, string>();
    const kv = nodeRuntime(store).edgeConfig();
    await kv.put("site:pk_preview", '{"v":1}');
    await kv.put("site:pk_other", '{"v":2}');
    await kv.delete("site:pk_other");
    expect([...store]).toEqual([["site:pk_preview", '{"v":1}']]);
  });

  test("the node waitUntil lets the work run on its own", async () => {
    let ran = false;
    const work = Promise.resolve().then(() => void (ran = true));
    expect(nodeRuntime().waitUntil(work)).toBeUndefined();
    await work;
    expect(ran).toBe(true);
  });

  test("the specs' own runtime has no cloudflare:workers, and gets the node adapters", async () => {
    expect((await workerRuntime()).kind).toBe("node");
  });

  test("a module runner that cannot find cloudflare:workers gets the node adapters too", async () => {
    const notFound = Object.assign(new Error("Cannot find package 'cloudflare:workers' imported from /app/platform/runtime.ts"), { code: "ERR_MODULE_NOT_FOUND" });
    expect((await loadWorkerRuntime(() => Promise.reject(notFound))).kind).toBe("node");
  });

  test("any other failure to load is not taken for an absent module", async () => {
    await expect(loadWorkerRuntime(() => Promise.reject(new Error("workerd crashed")))).rejects.toThrow("workerd crashed");
    const otherPackage = Object.assign(new Error("Cannot find package 'kv-polyfill' imported from /app/node_modules/x.js"), { code: "ERR_MODULE_NOT_FOUND" });
    await expect(loadWorkerRuntime(() => Promise.reject(otherPackage))).rejects.toThrow("kv-polyfill");
  });
});

describe("with cloudflare:workers", () => {
  test("EDGE_CONFIG and waitUntil come from the module", async () => {
    const written: [string, string][] = [];
    const held: Promise<unknown>[] = [];
    const runtime = await loadWorkerRuntime(async () => ({
      env: { EDGE_CONFIG: { put: async (key: string, value: string) => void written.push([key, value]), delete: async () => undefined } },
      waitUntil: (work: Promise<unknown>) => void held.push(work),
    }));
    const work = Promise.resolve();
    await runtime.edgeConfig().put("site:pk_preview", "{}");
    runtime.waitUntil(work);
    expect(runtime.kind).toBe("cloudflare");
    expect(written).toEqual([["site:pk_preview", "{}"]]);
    expect(held).toEqual([work]);
  });

  test("a missing binding fails where it is used", async () => {
    const runtime = await loadWorkerRuntime(async () => ({ env: {}, waitUntil: () => undefined }));
    expect(() => runtime.edgeConfig()).toThrow("The EDGE_CONFIG KV binding is missing");
  });
});
