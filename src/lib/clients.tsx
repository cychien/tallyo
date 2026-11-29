import { CLIENT_DIMENSIONS, type ClientDimensionName as ClientDimension } from "../../analytics/index.js";
import { Icon, type IconData } from "../components/icon.js";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": { Desktop: "桌機", Mobile: "手機", Tablet: "平板", unknown: "未知" },
  "zh-CN": { Desktop: "电脑", Mobile: "手机", Tablet: "平板", unknown: "未知" },
  en: { Desktop: "Desktop", Mobile: "Mobile", Tablet: "Tablet", unknown: "Unknown" },
});

export function isClientDimension(dimension: unknown): dimension is ClientDimension {
  return (CLIENT_DIMENSIONS as readonly unknown[]).includes(dimension);
}

/** A browser, OS or device class as people read it: browsers and systems by their own names, device classes in the app's language. */
export function clientValueText(dimension: ClientDimension, value: string): string {
  if (value === "") return m("unknown");
  if (dimension === "device" && (value === "Desktop" || value === "Mobile" || value === "Tablet")) return m(value);
  return value;
}

const LOGO_FILES = import.meta.glob<string>("../assets/clients/*.{svg,png}", { eager: true, query: "?url", import: "default" });
const logo = (file: string): string => LOGO_FILES[`../assets/clients/${file}`]!;

/** Each value's logo, as the brand draws it (a device class, our own colored mark); a value without one gets its kind's icon. */
const LOGOS: Readonly<Record<ClientDimension, Readonly<Record<string, string>>>> = {
  device: {
    Desktop: logo("device-desktop.svg"),
    Mobile: logo("device-mobile.svg"),
    Tablet: logo("device-tablet.svg"),
  },
  browser: {
    Chrome: logo("chrome.svg"),
    Safari: logo("safari.svg"),
    Edge: logo("edge.svg"),
    Firefox: logo("firefox.svg"),
    Opera: logo("opera.svg"),
    "Samsung Internet": logo("samsung-internet.svg"),
    "UC Browser": logo("uc-browser.svg"),
    "Yandex Browser": logo("yandex.png"),
    "Huawei Browser": logo("huawei.svg"),
    "Mi Browser": logo("xiaomi.svg"),
    DuckDuckGo: logo("duckduckgo.svg"),
    WebView: logo("webkit.svg"),
    Instagram: logo("instagram.svg"),
    Facebook: logo("facebook.svg"),
    Messenger: logo("messenger.svg"),
    Threads: logo("threads.svg"),
    LINE: logo("line.svg"),
    WeChat: logo("wechat.svg"),
    TikTok: logo("tiktok.svg"),
    LinkedIn: logo("linkedin.svg"),
    X: logo("x.svg"),
    Pinterest: logo("pinterest.svg"),
    Snapchat: logo("snapchat.svg"),
    "Google App": logo("google.svg"),
  },
  os: {
    macOS: logo("apple.svg"),
    iOS: logo("apple.svg"),
    iPadOS: logo("apple.svg"),
    Windows: logo("windows.svg"),
    Android: logo("android.svg"),
    Linux: logo("linux.svg"),
    ChromeOS: logo("chrome.svg"),
    HarmonyOS: logo("harmonyos.svg"),
  },
};

/** An unknown value's mark: solid, filled with currentColor; Hugeicons' free set has only outlines. */
const solid = (d: string): IconData => [["path", { d, fill: "currentColor", fillRule: "evenodd", clipRule: "evenodd", key: "0" }]];
const DESKTOP = solid(
  "M4.5 3.25h15a2.75 2.75 0 0 1 2.75 2.75v8.5A2.75 2.75 0 0 1 19.5 17.25h-15A2.75 2.75 0 0 1 1.75 14.5V6A2.75 2.75 0 0 1 4.5 3.25ZM10.25 18.25h3.5l.5 2.25h1.5a.75.75 0 0 1 0 1.5h-7.5a.75.75 0 0 1 0-1.5h1.5Z",
);
const BROWSER = solid(
  "M5 3h14a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm.75 3.25a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm3 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM2 9.75v1h20v-1Z",
);

const UNKNOWN = logo("unknown.svg");

const FALLBACK: Readonly<Record<ClientDimension, IconData>> = { browser: BROWSER, os: DESKTOP, device: DESKTOP };

/** The value's mark: the brand's logo for a browser or system, a colored computer, tablet or phone for a device class, a question mark when unknown, else its kind's icon. */
export function ClientIcon({ dimension, value, size = 16 }: { readonly dimension: ClientDimension; readonly value: string; readonly size?: number }) {
  const src = LOGOS[dimension][value] ?? (value ? undefined : UNKNOWN);
  if (src) return <img src={src} alt="" width={size} height={size} style={{ width: size, height: size }} className="shrink-0 object-contain" />;
  return <Icon icon={FALLBACK[dimension]} size={size} strokeWidth={0} className="text-faint" />;
}
