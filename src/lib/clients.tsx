import { BrowserIcon, ComputerIcon, SmartPhone01Icon, Tablet01Icon } from "@hugeicons/core-free-icons";

import { CLIENT_DIMENSIONS, type ClientDimensionName as ClientDimension } from "../../analytics/index.js";
import { Icon, type IconData } from "../components/icon.js";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": { Desktop: "桌機", Mobile: "手機", Tablet: "平板", unknown: "未知" },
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

/** Each value's logo, as the brand draws it; a value without one gets its kind's icon. */
const LOGOS: Readonly<Record<Exclude<ClientDimension, "device">, Readonly<Record<string, string>>>> = {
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

const DEVICE_ICONS: Readonly<Record<string, IconData>> = { Desktop: ComputerIcon, Mobile: SmartPhone01Icon, Tablet: Tablet01Icon };

const FALLBACK: Readonly<Record<ClientDimension, IconData>> = { browser: BrowserIcon, os: ComputerIcon, device: ComputerIcon };

/** The value's mark: the brand's logo for a browser or system, a computer, tablet or phone for a device class, else its kind's icon. */
export function ClientIcon({ dimension, value }: { readonly dimension: ClientDimension; readonly value: string }) {
  const src = dimension === "device" ? undefined : LOGOS[dimension][value];
  if (src) return <img src={src} alt="" width={16} height={16} className="size-4 shrink-0 object-contain" />;
  const icon = dimension === "device" ? DEVICE_ICONS[value] : undefined;
  return <Icon icon={icon ?? FALLBACK[dimension]} size={16} className={icon ? "text-ink-2" : "text-mute-2"} />;
}
