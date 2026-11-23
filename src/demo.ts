import { DEMO_API_PATH, DEMO_BASEPATH, DEMO_ORG_ID, DEMO_READY_MESSAGE, DEMO_SITE_ID } from "../demo/identity.js";
import { messages } from "./i18n/index.js";

const m = messages({ "zh-TW": { locked: "Demo 中未開放" }, en: { locked: "Not available in the demo" } });

/**
 * The public demo is this app under `/demo` (demo/identity.ts), framed by the website. It reads
 * through the website's caching proxy, so it never wakes the server the app's own people use, holds
 * no session, keeps nothing in this browser's storage, and shows only the pages it may read.
 */
export const IN_DEMO = typeof location !== "undefined" && (location.pathname === DEMO_BASEPATH || location.pathname.startsWith(`${DEMO_BASEPATH}/`));

export { DEMO_BASEPATH, DEMO_ORG_ID, DEMO_SITE_ID };

/** The website's proxy (`WEBSITE_ORIGIN` in parlor.config.ts): production's, or the local one in development. */
export function demoApiUrl(): string {
  return `${import.meta.env.VITE_WEBSITE_ORIGIN as string}${DEMO_API_PATH}`;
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
