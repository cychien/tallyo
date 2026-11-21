/**
 * The browser, operating system and device class a request's user agent names, read once per
 * request by the collector and stamped on the session like its source. Names only, never versions:
 * reduced user agents (Chrome, Safari) freeze them anyway. '' when the agent says nothing we know.
 * iPadOS Safari presents itself as a Mac by default, so such iPads count as macOS desktops.
 */
export interface ClientStamp {
  readonly browser: string;
  readonly os: string;
  readonly device: string;
}

const IN_APP_BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/MessengerForiOS|MessengerLiteForiOS|FB_IAB\/MESSENGER/, "Messenger"],
  [/ Barcelona /, "Threads"],
  [/ Instagram /, "Instagram"],
  [/FBAN\/|FBAV\/|FB_IAB\//, "Facebook"],
  [/ Line\//, "LINE"],
  [/MicroMessenger\//, "WeChat"],
  [/musical_ly|BytedanceWebview|TikTok/, "TikTok"],
  [/LinkedInApp/, "LinkedIn"],
  [/Twitter for |TwitterAndroid/, "X"],
  [/Pinterest/, "Pinterest"],
  [/Snapchat/, "Snapchat"],
  [/ GSA\//, "Google App"],
];

const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Edg(?:e|A|iOS)?\//, "Edge"],
  [/OPR\/|OPiOS\/|OPT\/|Opera/, "Opera"],
  [/YaBrowser\//, "Yandex Browser"],
  [/UCBrowser\//, "UC Browser"],
  [/QQBrowser\//, "QQ Browser"],
  [/HuaweiBrowser\//, "Huawei Browser"],
  [/MiuiBrowser\//, "Mi Browser"],
  [/Whale\//, "Whale"],
  [/DuckDuckGo\/|Ddg\//, "DuckDuckGo"],
  [/FxiOS\/|Firefox\//, "Firefox"],
  [/CriOS\//, "Chrome"],
  [/; wv\)/, "WebView"],
  [/Chrome\/|Chromium\//, "Chrome"],
  [/Version\/[\d.]+.* Safari\//, "Safari"],
];

export const BROWSER_NAMES = [...new Set([...IN_APP_BROWSERS, ...BROWSERS].map(([, name]) => name))];

const OPERATING_SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPad/, "iPadOS"],
  [/iPhone|iPod/, "iOS"],
  [/HarmonyOS|OpenHarmony/, "HarmonyOS"],
  [/Android/, "Android"],
  [/CrOS/, "ChromeOS"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS X/, "macOS"],
  [/Linux|X11/, "Linux"],
];

export const OS_NAMES = OPERATING_SYSTEMS.map(([, name]) => name);

export const DEVICE_CLASSES = ["Desktop", "Mobile", "Tablet"] as const;
export type DeviceClass = (typeof DEVICE_CLASSES)[number];

export function clientOf(userAgent: string): ClientStamp {
  const os = firstMatch(OPERATING_SYSTEMS, userAgent);
  return { browser: browserOf(userAgent, os), os, device: deviceOf(userAgent, os) };
}

function browserOf(userAgent: string, os: string): string {
  const named = firstMatch(IN_APP_BROWSERS, userAgent) || firstMatch(BROWSERS, userAgent);
  if (named !== "") return named;
  // WKWebView in an iOS app: WebKit without Safari's own token.
  return (os === "iOS" || os === "iPadOS") && /AppleWebKit\//.test(userAgent) ? "WebView" : "";
}

function deviceOf(userAgent: string, os: string): DeviceClass | "" {
  if (os === "iPadOS" || /Tablet|PlayBook|Silk\//.test(userAgent)) return "Tablet";
  if (os === "iOS" || /Mobi|Windows Phone/.test(userAgent)) return "Mobile";
  if (os === "Android" || os === "HarmonyOS") return "Tablet";
  return os === "" ? "" : "Desktop";
}

function firstMatch(rules: readonly (readonly [RegExp, string])[], userAgent: string): string {
  return rules.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "";
}
