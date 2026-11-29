import { createElement, Fragment, type ReactNode } from "react";

import { browserLocale } from "../../i18n/browser.js";
import { DEFAULT_LOCALE, defineMessages, INTL_LOCALE, isChinese, type Locale, type Message, type Translate, type Values } from "../../i18n/index.js";
import { en } from "./en.js";
import { zhCN } from "./zh-CN.js";
import { zhTW } from "./zh-TW.js";

/** Fixed for the page's life: changing language reloads the app (see `switchLocale`). */
export const locale: Locale = typeof document === "undefined" ? DEFAULT_LOCALE : browserLocale();
export const intlLocale: string = INTL_LOCALE[locale];
/** Either Chinese: what the two share apart from their script (no letter case, 、 between list items, 萬/万). */
export const chinese: boolean = isChinese(locale);

export interface ClientTranslate<K extends string> extends Translate<K> {
  /** The message with React nodes in its placeholders, e.g. a bold name inside a sentence. */
  rich(key: K, values: Readonly<Record<string, ReactNode>>): ReactNode;
}

/** A module's messages in the app's language; Traditional Chinese names the keys, every other locale must carry each one. */
export function messages<const Z extends Readonly<Record<string, Message>>>(
  dictionaries: { readonly "zh-TW": Z } & { readonly [L in Exclude<Locale, "zh-TW">]: Readonly<Record<keyof Z & string, Message>> },
): ClientTranslate<keyof Z & string> {
  const translate = defineMessages(dictionaries).in(locale) as ClientTranslate<keyof Z & string>;
  translate.rich = (key, values) =>
    createElement(
      Fragment,
      null,
      ...translate.parts<ReactNode>(key, values as Readonly<Record<string, ReactNode | string | number>>).map((part, index) =>
        createElement(Fragment, { key: index }, part),
      ),
    );
  return translate;
}

/**
 * D28: the shared vocabulary. Dimension and metric keys mirror the analytics catalog
 * (`dimension.<name>`, `metric.<name>`, `attribution.<model>`); a missing key reads as itself.
 */
const catalog = defineMessages({ "zh-TW": zhTW, "zh-CN": zhCN, en }).in(locale);

export type MessageKey = keyof typeof zhTW;

export function t(key: MessageKey | (string & {}), values?: Values): string {
  return catalog(key as MessageKey, values);
}
