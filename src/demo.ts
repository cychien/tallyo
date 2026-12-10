import { DEMO_API_PATH, DEMO_BASEPATH, DEMO_READY_MESSAGE, DEMOS } from "../demo/identity.js";
import { locale, messages } from "./i18n/index.js";
import { PREVIEW } from "./lib/preview.js";

const m = messages({ "zh-TW": { locked: "Demo 中未開放" }, "zh-CN": { locked: "Demo 中未开放" }, en: { locked: "Not available in the demo" } });

/**
 * The public demo is this app under `/demo` (demo/identity.ts), framed by the website. It reads
 * through the website's caching proxy, so it never wakes the server the app's own people use, holds
 * no session, keeps nothing in this browser's storage, and shows only the pages it may read. A preview
 * has none: its website proxy is production's (src/routes/demo.$.tsx says so instead).
 */
export const IN_DEMO =
  !PREVIEW && typeof location !== "undefined" && (location.pathname === DEMO_BASEPATH || location.pathname.startsWith(`${DEMO_BASEPATH}/`));

export { DEMO_BASEPATH };

/** The store of the reader's language (demo/stores/): its org and site, with its market's places, sources and prices. */
export const DEMO_ORG_ID = DEMOS[locale].orgId;
export const DEMO_SITE_ID = DEMOS[locale].siteId;

/** The website's proxy (`WEBSITE_ORIGIN` in parlor.config.ts), production's or the local one in development, for this language's store. */
export function demoApiUrl(): string {
  return `${import.meta.env.VITE_WEBSITE_ORIGIN as string}${DEMO_API_PATH}/${locale}`;
}

/**
 * Tells the framing page the demo is ready to be seen, so it can drop its loading state then rather
 * than at the document's load, before any data. The parent may be any page, so the target is `*`; the
 * message says nothing but that.
 */
export function announceDemoReady(): void {
  if (window.parent !== window) window.parent.postMessage({ type: DEMO_READY_MESSAGE }, "*");
}

/** Sign-up on the app itself, outside the demo; demo links open it in the whole window, not the frame. */
export function demoSignUpUrl(): string {
  return `${location.origin}/sign-up`;
}

export const DEMO_LOCKED_HINT = m("locked");

/** The site pages the demo opens; every other page sends it back to the overview. */
const DEMO_PAGES = [/^\/sites\/[^/]+\/?$/, /^\/sites\/[^/]+\/(distribution|visitors|sources|funnels|goals)\/?$/, /^\/sites\/[^/]+\/visitors\/[^/]+\/?$/];

export function demoAllows(pathname: string): boolean {
  return DEMO_PAGES.some((page) => page.test(pathname));
}
