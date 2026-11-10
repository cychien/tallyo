const regionNames = new Intl.DisplayNames(["zh-Hant-TW"], { type: "region" });

const SHORT_NAMES: Readonly<Record<string, string>> = { HK: "香港", MO: "澳門" };

/** A country's zh-TW name from its ISO 3166-1 alpha-2 code: TW → 台灣. Unknown codes show as they are. */
export function countryName(code: string): string {
  if (!code) return "未知";
  const upper = code.toUpperCase();
  if (SHORT_NAMES[upper]) return SHORT_NAMES[upper];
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
