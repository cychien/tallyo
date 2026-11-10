import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "vitest";

/**
 * Text stays on the pixel grid only through the type scale in styles/theme.css: each size carries a line
 * height measured to center CJK and digits, and every other line height is whole pixels. A size outside the
 * scale (text-sm, text-[13px]) renders unstyled or off-center, and a ratio line height (leading-[1.6],
 * leading-none) gives a fractional box that moves everything below it off the grid.
 */
const SRC = dirname(fileURLToPath(import.meta.url));
const SCALE = new Set([...readFileSync(join(SRC, "styles/theme.css"), "utf8").matchAll(/^\s*--text-([\d\\.]+):/gm)].map(([, size]) => size!.replace("\\", "")));

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".spec.ts") && !entry.name.endsWith(".gen.ts") ? [path] : [];
  });
}

const CLASS = /(?<=^|[\s"'`{(:!])(text-(?:\[[\d.]+(?:px|r?em)\]|xs|sm|base|md|lg|\d?xl|[\d.]+)|leading-(?:none|\[[\d.]+\]))(?=$|[\s"'`}),!])/g;

test("every font size is on the type scale and every line height is whole pixels", () => {
  expect(SCALE.size).toBeGreaterThan(10);
  const violations: string[] = [];
  for (const file of sources(SRC)) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(CLASS)) {
      const size = /^text-([\d.]+)$/.exec(name!)?.[1];
      if (size === undefined || !SCALE.has(size)) violations.push(`${relative(SRC, file)}: ${name}`);
    }
  }
  expect(violations).toEqual([]);
});
