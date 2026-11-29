export const LOCALES = ["zh-TW", "zh-CN", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "zh-TW";

/** Shared by gettallyo.com and app.gettallyo.com, so a choice made on one holds on the other. */
export const LOCALE_COOKIE = "tallyo_locale";
/** A link that names its language, e.g. the website's sign-up button: `?lang=en`. */
export const LOCALE_PARAM = "lang";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** BCP 47 tags for `Intl` and `<html lang>`. */
export const INTL_LOCALE: Readonly<Record<Locale, string>> = { "zh-TW": "zh-TW", "zh-CN": "zh-CN", en: "en-US" };
export const HTML_LANG: Readonly<Record<Locale, string>> = { "zh-TW": "zh-Hant", "zh-CN": "zh-Hans", en: "en" };
/** Each language in its own words, as a picker lists them. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { "zh-TW": "繁體中文", "zh-CN": "简体中文", en: "English" };

/** Both Chineses share wording rules English does not: no letter case, no spaces between list items, 萬/万 for 10,000. */
export function isChinese(locale: Locale): locale is "zh-TW" | "zh-CN" {
  return locale !== "en";
}

/** Traditional for Taiwan, Hong Kong, Macao or an explicit Hant; Simplified for every other Chinese, bare `zh` included. */
function chineseLocale(subtags: readonly string[]): Locale {
  if (subtags.includes("hant")) return "zh-TW";
  if (subtags.includes("hans")) return "zh-CN";
  return subtags.some((subtag) => subtag === "tw" || subtag === "hk" || subtag === "mo") ? "zh-TW" : "zh-CN";
}

/**
 * The first language tag Tallyo speaks. A browser that names languages but none of ours gets
 * English; one that names none gets `fallback`.
 */
export function negotiateLocale(preferred: readonly string[], fallback: Locale = DEFAULT_LOCALE): Locale {
  for (const tag of preferred) {
    const [language = "", ...subtags] = tag.trim().toLowerCase().split(/[-_]/);
    if (language === "zh") return chineseLocale(subtags);
    if (language === "en") return "en";
  }
  return preferred.some((tag) => tag.trim() !== "" && tag.trim() !== "*") ? "en" : fallback;
}

/** `Accept-Language` tags, most preferred first. */
export function acceptedLanguages(header: string | null | undefined): string[] {
  if (!header) return [];
  return header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((param) => /^\s*q=([\d.]+)\s*$/.exec(param)?.[1]).find((value) => value !== undefined);
      return { tag: tag.trim(), q: q === undefined ? 1 : Number(q), index };
    })
    .filter((entry) => entry.tag !== "" && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map((entry) => entry.tag);
}

export function cookieLocale(cookieHeader: string | null | undefined): Locale | undefined {
  if (!cookieHeader) return undefined;
  for (const pair of cookieHeader.split(";")) {
    const [name, value] = pair.trim().split("=");
    if (name === LOCALE_COOKIE && isLocale(value)) return value;
  }
  return undefined;
}

/** The language a request reads in: the person's choice, else what the browser asks for. */
export function requestLocale(request: Request | undefined, fallback: Locale = DEFAULT_LOCALE): Locale {
  return headersLocale(request?.headers, fallback);
}

export function headersLocale(headers: Headers | undefined, fallback: Locale = DEFAULT_LOCALE): Locale {
  if (!headers) return fallback;
  return cookieLocale(headers.get("cookie")) ?? negotiateLocale(acceptedLanguages(headers.get("accept-language")), fallback);
}

/** A count's forms, chosen by `values.count` (else `values.n`); Chinese needs only `other`. */
export interface Plural {
  readonly one?: string;
  readonly other: string;
}
export type Message = string | Plural;
export type Values = Readonly<Record<string, string | number>>;

export interface Translate<K extends string> {
  /** `{name}` takes `values.name`; a plural message picks its form by `values.count`. */
  (key: K, values?: Values): string;
  /** The message split around its placeholders, each filled with any value: for bold text or links inside a sentence. */
  parts<V>(key: K, values: Readonly<Record<string, V | string | number>>): (string | V)[];
  readonly locale: Locale;
}

export interface Messages<K extends string> {
  in(locale: Locale): Translate<K>;
}

/** One module's messages in every locale; Traditional Chinese names the keys and every other locale must carry each one. */
export function defineMessages<const Z extends Readonly<Record<string, Message>>>(
  dictionaries: { readonly "zh-TW": Z } & { readonly [L in Exclude<Locale, "zh-TW">]: Readonly<Record<keyof Z & string, Message>> },
): Messages<keyof Z & string> {
  const cache = new Map<Locale, Translate<keyof Z & string>>();
  return {
    in(locale) {
      let translate = cache.get(locale);
      if (!translate) {
        translate = translator(locale, dictionaries[locale] as Readonly<Record<string, Message>>);
        cache.set(locale, translate);
      }
      return translate;
    },
  };
}

const pluralRules = new Map<Locale, Intl.PluralRules>();

function pick(locale: Locale, message: Message, values: Readonly<Record<string, unknown>> | undefined): string {
  if (typeof message === "string") return message;
  const count = values?.["count"] ?? values?.["n"];
  if (typeof count !== "number") return message.other;
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(INTL_LOCALE[locale]);
    pluralRules.set(locale, rules);
  }
  return (rules.select(count) === "one" ? message.one : undefined) ?? message.other;
}

const PLACEHOLDER = /\{(\w+)\}/g;

function translator<K extends string>(locale: Locale, dictionary: Readonly<Record<string, Message>>): Translate<K> {
  const raw = (key: string, values: Readonly<Record<string, unknown>> | undefined) => {
    const message = dictionary[key];
    return message === undefined ? key : pick(locale, message, values);
  };
  const translate = ((key: K, values?: Values) => {
    const message = raw(key, values);
    if (!values) return message;
    return message.replace(PLACEHOLDER, (placeholder, name: string) => (name in values ? String(values[name]) : placeholder));
  }) as Translate<K>;
  translate.parts = <V,>(key: K, values: Readonly<Record<string, V | string | number>>) => {
    const out: (string | V)[] = [];
    let last = 0;
    const message = raw(key, values);
    for (const match of message.matchAll(PLACEHOLDER)) {
      const name = match[1] as string;
      if (!(name in values)) continue;
      if (match.index > last) out.push(message.slice(last, match.index));
      const value = values[name] as V | string | number;
      out.push(typeof value === "number" ? String(value) : value);
      last = match.index + match[0].length;
    }
    if (last < message.length) out.push(message.slice(last));
    return out;
  };
  Object.defineProperty(translate, "locale", { value: locale });
  return translate;
}
