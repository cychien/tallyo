import { LanguageCircleIcon } from "@hugeicons/core-free-icons";
import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { useEffect, useRef } from "react";

import { rememberedLocale, rememberLocale } from "../../i18n/browser.js";
import { HTML_LANG, isLocale, type Locale, LOCALE_NAMES, LOCALE_PARAM, LOCALES } from "../../i18n/index.js";
import { Icon } from "../components/icon.js";
import { cx } from "../lib/cx.js";
import { locale } from "./index.js";

export { LOCALE_NAMES };

export const OTHER_LOCALES: readonly Locale[] = LOCALES.filter((candidate) => candidate !== locale);

/** Keeps the choice for this browser (and the website) and reloads the app in it. */
export function switchLocale(next: Locale): void {
  if (next === locale) return;
  rememberLocale(next);
  const url = new URL(window.location.href);
  url.searchParams.delete(LOCALE_PARAM);
  window.location.replace(url);
}

/** A link's `?lang=` (the website's sign-up button, say) is kept as this browser's choice and taken off the address bar. */
export function adoptLocaleFromUrl(): void {
  const url = new URL(window.location.href);
  const fromLink = url.searchParams.get(LOCALE_PARAM);
  if (fromLink === null) return;
  if (isLocale(fromLink)) rememberLocale(fromLink);
  url.searchParams.delete(LOCALE_PARAM);
  window.history.replaceState(window.history.state, "", url);
}

/**
 * The account's language and this browser's agree: a choice made on this browser becomes the
 * account's (its emails and push notifications follow), and a browser that never chose takes the
 * account's, so a new phone opens in the language picked on the laptop.
 */
export function useLocaleSync(): void {
  const profile = useActionQuery("getProfile", {});
  const update = useActionMutation("updateProfile");
  const synced = useRef(false);
  const stored = profile.data?.locale;
  useEffect(() => {
    if (stored === undefined || synced.current) return;
    synced.current = true;
    if (stored === locale) return;
    if (stored === null || rememberedLocale() === locale) update.mutate({ locale });
    else switchLocale(stored);
  }, [stored, update]);
}

/** The bare pages' footer links to the other languages. */
export function LanguageToggle({ className }: { readonly className?: string | undefined }) {
  return (
    <span className={cx("inline-flex items-center gap-2.5", className)}>
      <Icon icon={LanguageCircleIcon} size={13} className="-mr-1" />
      {OTHER_LOCALES.map((other) => (
        <button key={other} type="button" lang={HTML_LANG[other]} onClick={() => switchLocale(other)} className="rounded-sm transition-colors hover:text-ink-2">
          {LOCALE_NAMES[other]}
        </button>
      ))}
    </span>
  );
}
