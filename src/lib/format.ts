import { chinese, intlLocale, locale, messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": {
    yesterday: "昨天",
    justNow: "剛剛",
    unauthenticated: "請先登入",
    forbidden: "你沒有權限執行這個動作",
    not_found: "找不到這個項目，可能已被刪除",
    invalid_input: "內容有誤，請檢查後再試一次",
    failed: "發生錯誤，請再試一次",
    offline: "連不上伺服器，請檢查網路後再試一次",
  },
  "zh-CN": {
    yesterday: "昨天",
    justNow: "刚刚",
    unauthenticated: "请先登录",
    forbidden: "你没有权限执行此操作",
    not_found: "找不到该内容，可能已被删除",
    invalid_input: "内容有误，请检查后重试",
    failed: "出错了，请重试",
    offline: "无法连接服务器，请检查网络后重试",
  },
  en: {
    yesterday: "Yesterday",
    justNow: "Just now",
    unauthenticated: "Please sign in first",
    forbidden: "You don't have permission to do this",
    not_found: "This item couldn't be found. It may have been deleted",
    invalid_input: "Something isn't right. Check and try again",
    failed: "Something went wrong. Please try again",
    offline: "Can't reach the server. Check your connection and try again",
  },
});

const numberFormat = new Intl.NumberFormat(intlLocale);

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? "–" : numberFormat.format(value);
}

/** A share or rate stored as a fraction (0.162 → "16.2%"). */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? "–" : `${(value * 100).toFixed(digits)}%`;
}

const WHOLE_UNIT_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

/** NT$ for TWD in every language (zh-TW alone renders a bare $), the locale's form (US$, ￥...) for the rest. */
export function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return "–";
  const digits = WHOLE_UNIT_CURRENCIES.has(currency) ? 0 : 2;
  if (currency === "TWD") return `NT$${new Intl.NumberFormat(intlLocale, { maximumFractionDigits: digits }).format(value)}`;
  return new Intl.NumberFormat(intlLocale, { style: "currency", currency, maximumFractionDigits: digits }).format(value);
}

const compactFormat = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Chart axes: 12,000 → "1.2 萬", "1.2 万" or "12K"; 100,000,000 → "1 億", "1 亿" or "100M". */
export function formatCompact(value: number): string {
  if (!chinese) return compactFormat.format(value);
  const abs = Math.abs(value);
  if (abs >= 1e8) return `${trim(value / 1e8)} ${locale === "zh-TW" ? "億" : "亿"}`;
  if (abs >= 1e4) return `${trim(value / 1e4)} ${locale === "zh-TW" ? "萬" : "万"}`;
  return numberFormat.format(value);
}

export function formatCompactMoney(value: number, currency: string): string {
  const prefix = currency === "TWD" ? "NT$" : `${currency} `;
  return `${prefix}${formatCompact(value)}`;
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(value >= 10 ? 0 : 1).replace(/\.0$/, "");
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(intlLocale, { year: "numeric", month: chinese ? "2-digit" : "short", day: "2-digit" });
}

/** "11/7" for a YYYY-MM-DD or ISO instant. */
export function formatShortDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return year && month && day ? `${month}/${day}` : value;
}

const monthDayFormat = new Intl.DateTimeFormat(intlLocale, { month: chinese ? "numeric" : "short", day: "numeric", timeZone: "UTC" });

/** "10月9日" or "Oct 9" for a YYYY-MM-DD. */
export function formatMonthDay(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (!month || !day) return value;
  return chinese ? `${month}月${day}日` : monthDayFormat.format(Date.UTC(year ?? 2000, month - 1, day));
}

const relativeFormat = new Intl.RelativeTimeFormat(intlLocale, { numeric: "always", style: chinese ? "long" : "short" });

/** "剛剛", "3 分鐘前" or "3 min. ago"; past a year, the date. */
export function formatRelative(iso: string | number, now = Date.now()): string {
  const at = typeof iso === "number" ? iso : Date.parse(iso);
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 10) return m("justNow");
  if (seconds < 60) return relative(seconds, "second");
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return relative(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days === 1) return m("yesterday");
  if (days < 7) return relative(days, "day");
  if (days < 30) return relative(Math.floor(days / 7), "week");
  if (days < 365) return relative(Math.floor(days / 30), "month");
  return formatDate(new Date(at).toISOString());
}

function relative(value: number, unit: Intl.RelativeTimeFormatUnit): string {
  return chinese ? relativeFormat.format(-value, unit).replace(/(\d)(?=[^\d\s])/, "$1 ") : relativeFormat.format(-value, unit);
}

const unitFormats = new Map<string, Intl.NumberFormat>();

function unitAmount(value: number, unit: "second" | "minute" | "hour" | "day"): string {
  let format = unitFormats.get(unit);
  if (!format) {
    format = new Intl.NumberFormat(intlLocale, { style: "unit", unit, unitDisplay: chinese ? "long" : "short" });
    unitFormats.set(unit, format);
  }
  return chinese ? format.format(value).replace(/(\d)(?=[^\d\s])/, "$1 ") : format.format(value);
}

/** A median step time: "6 分鐘" or "6 min", "3 小時", "2 天". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "–";
  if (seconds < 60) return unitAmount(Math.round(seconds), "second");
  const minutes = seconds / 60;
  if (minutes < 60) return unitAmount(Math.round(minutes), "minute");
  const hours = minutes / 60;
  if (hours < 48) return unitAmount(Math.round(hours), "hour");
  return unitAmount(Math.round(hours / 24), "day");
}

/**
 * The change from `previous` to `current`: a relative change for counts and money, a difference
 * in percentage points for rates. Null when there is nothing to compare against.
 */
export function changeOf(current: number | null | undefined, previous: number | null | undefined, kind: "relative" | "points" = "relative"): number | null {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  if (kind === "points") return current - previous;
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous;
}

const HAS_CJK = /[㐀-鿿]/;
const PERSON_CODES = new Set(["unauthenticated", "forbidden", "not_found", "invalid_input"]);

/**
 * What to tell a person about a failed action. Actions word their person-facing errors in the
 * request's language and the rest in English for agents: a Chinese reader sees only Chinese
 * messages, else the code's text; an English reader sees any message but a schema's complaint.
 */
export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return m("failed");
  if (error instanceof TypeError) return m("offline");
  const { code, issues } = error as { readonly code?: unknown; readonly issues?: unknown };
  const known = typeof code === "string" && PERSON_CODES.has(code) ? (code as "unauthenticated" | "forbidden" | "not_found" | "invalid_input") : undefined;
  const readable = chinese ? HAS_CJK.test(error.message) : known !== undefined && issues === undefined && !HAS_CJK.test(error.message) && error.message !== "";
  if (readable) return error.message.replace(/[。.]$/, "");
  return known ? m(known) : m("failed");
}

/** Items side by side: "A、B" or "A, B". */
export function joinList(items: readonly string[]): string {
  return items.join(chinese ? "、" : ", ");
}
