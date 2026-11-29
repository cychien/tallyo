import { existsSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { OG_OUTPUT, ogSources, ogStamp, readManifest } from "./og-source";

describe("share images", () => {
  it("gives every article its own share image, rendered from its current headline", () => {
    const manifest = readManifest();
    const sources = ogSources();
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(existsSync(new URL(`${source.key}.jpg`, OG_OUTPUT)), `${source.key}.jpg is missing: run pnpm website:og`).toBe(true);
      expect(manifest[source.key], `${source.key}.jpg is stale: run pnpm website:og`).toBe(ogStamp(source));
    }
  });
});
