/**
 * Renders each article's share image: its headline set on the post template, in the site's own fonts, by the locally
 * installed Google Chrome, then encoded as JPEG. Run `pnpm website:og` after adding an article or changing a headline;
 * only images whose stamp changed are rendered again. The images and their stamps are committed, so a build needs no browser.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { chromium } from "playwright-core";
import sharp from "sharp";

import { OG_MANIFEST, OG_OUTPUT, OG_TEMPLATE, ogSources, ogStamp, readManifest } from "../src/lib/og-source.ts";

const WIDTH = 1200;
const HEIGHT = 630;
const FONTS = new URL("../node_modules/@fontsource-variable/", import.meta.url);

function page(headline: string, lang: string): string {
  const cjk = lang.startsWith("zh-Hans") ? "noto-sans-sc" : "noto-sans-tc";
  const family = lang.startsWith("zh-Hans") ? "Noto Sans SC Variable" : "Noto Sans TC Variable";
  const escaped = headline.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<link rel="stylesheet" href="${new URL("geist/index.css", FONTS)}"><link rel="stylesheet" href="${new URL(`${cjk}/index.css`, FONTS)}">
<style>
html, body { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
body { background: url("${OG_TEMPLATE}") 0 0 / ${WIDTH}px ${HEIGHT}px no-repeat; font-family: "Geist Variable", "${family}", sans-serif; }
.title { position: absolute; left: 72px; top: 150px; width: 730px; height: 360px; display: flex; align-items: center; }
h1 { margin: 0; font-size: 64px; font-weight: 700; line-height: 1.24; letter-spacing: -0.02em; color: #1C1B19; text-wrap: balance; }
</style></head><body><div class="title"><h1>${escaped}</h1></div></body></html>`;
}

const sources = ogSources();
const manifest = readManifest();
const stale = sources.filter((source) => manifest[source.key] !== ogStamp(source));
if (stale.length === 0) {
  console.log(`${sources.length} share images are up to date`);
} else {
  const browser = await chromium.launch({ channel: "chrome" });
  const scratch = mkdtempSync(join(tmpdir(), "og-"));
  try {
    const tab = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    for (const source of stale) {
      const html = join(scratch, "page.html");
      writeFileSync(html, page(source.headline, source.lang));
      await tab.goto(pathToFileURL(html).href, { waitUntil: "load" });
      await tab.evaluate(async () => {
        await document.fonts.ready;
        const title = document.querySelector("h1")!;
        for (let size = 64; size >= 44; size -= 4) {
          title.style.fontSize = `${size}px`;
          if (title.getBoundingClientRect().height <= size * 1.24 * 3 + 1) break;
        }
      });
      const png = await tab.screenshot({ type: "png" });
      const out = fileURLToPath(new URL(`${source.key}.jpg`, OG_OUTPUT));
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, await sharp(png).jpeg({ quality: 86, mozjpeg: true }).toBuffer());
      manifest[source.key] = ogStamp(source);
      console.log(`rendered ${source.key}.jpg`);
    }
  } finally {
    await browser.close();
    rmSync(scratch, { recursive: true, force: true });
  }
}
const live = new Set(sources.map((source) => source.key));
const kept = Object.fromEntries(Object.entries(manifest).filter(([key]) => live.has(key)).sort());
writeFileSync(OG_MANIFEST, `${JSON.stringify(kept, null, 2)}\n`);
