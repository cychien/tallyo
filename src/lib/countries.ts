import type { Locale } from "../../i18n/index.js";
import { locale, messages } from "../i18n/index.js";

const m = messages({ "zh-TW": { unknown: "未知" }, "zh-CN": { unknown: "未知" }, en: { unknown: "Unknown" } });

const REGION_LOCALES: Readonly<Record<Locale, string>> = { "zh-TW": "zh-Hant-TW", "zh-CN": "zh-Hans-CN", en: "en-US" };
const regionNames = new Intl.DisplayNames([REGION_LOCALES[locale]], { type: "region" });

const SHORT_NAMES: Readonly<Record<Locale, Readonly<Record<string, string>>>> = { "zh-TW": { HK: "香港", MO: "澳門" }, "zh-CN": { HK: "香港", MO: "澳门" }, en: { HK: "Hong Kong", MO: "Macao" } };

/** A country's name in the app's language from its ISO 3166-1 alpha-2 code: TW → 台灣. Unknown codes show as they are. */
export function countryName(code: string): string {
  if (!code) return m("unknown");
  const upper = code.toUpperCase();
  const short = SHORT_NAMES[locale][upper];
  if (short) return short;
  if (!/^[A-Z]{2}$/.test(upper)) return code;
  try {
    return regionNames.of(upper) ?? code;
  } catch {
    return code;
  }
}

/** The flag emoji of an ISO 3166-1 alpha-2 code, or null for anything else (XX, T1, ""). */
export function flagEmoji(code: string): string | null {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === "XX") return null;
  return String.fromCodePoint(...[...upper].map((letter) => 0x1f1e6 + letter.charCodeAt(0) - 65));
}
