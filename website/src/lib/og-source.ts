import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";

/** Each article's share image: the post template with the article's headline set on it, rendered by `scripts/og-images.ts`. */
const WEBSITE = new URL("../../", import.meta.url);
export const OG_TEMPLATE = new URL("src/assets/og/post-template.png", WEBSITE);
export const OG_MANIFEST = new URL("src/assets/og/manifest.json", WEBSITE);
export const OG_OUTPUT = new URL("public/og/", WEBSITE);
const CONTENT = new URL("src/content/", WEBSITE);
const SECTIONS = ["blog", "growth"] as const;
const LANG: Readonly<Record<string, string>> = { "zh-tw": "zh-Hant-TW", "zh-cn": "zh-Hans-CN", en: "en" };
/** Bumped when the layout in `scripts/og-images.ts` changes, so every image is rendered again. */
const LAYOUT_VERSION = 1;

export interface OgSource {
  /** `<section>/<language folder>/<slug>`, which is also the image's path under `public/og/`. */
  readonly key: string;
  readonly headline: string;
  readonly lang: string;
}

export function ogSources(): OgSource[] {
  return SECTIONS.flatMap((section) =>
    readdirSync(new URL(`${section}/`, CONTENT), { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((folder) =>
      readdirSync(new URL(`${section}/${folder.name}/`, CONTENT)).filter((file) => file.endsWith(".mdx")).map((file) => {
        const text = readFileSync(new URL(`${section}/${folder.name}/${file}`, CONTENT), "utf8");
        const headline = yamlScalar(/^headline:\s*(.+)$/m.exec(text)?.[1]);
        if (!headline) throw new Error(`${section}/${folder.name}/${file} has no headline`);
        return { key: `${section}/${folder.name}/${file.slice(0, -".mdx".length)}`, headline, lang: LANG[folder.name] ?? folder.name };
      }),
    ),
  );
}

/** A one-line YAML scalar as frontmatter writes it: plain, 'single-quoted', or "double-quoted". */
function yamlScalar(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value) as string;
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
  return value;
}

/** What an image was rendered from; a stored stamp that no longer matches means the image is stale. */
export function ogStamp(source: OgSource): string {
  return createHash("sha256").update(readFileSync(OG_TEMPLATE)).update(`${LAYOUT_VERSION}\n${source.lang}\n${source.headline}`).digest("hex").slice(0, 16);
}

export function readManifest(): Record<string, string> {
  try {
    return JSON.parse(readFileSync(OG_MANIFEST, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}
