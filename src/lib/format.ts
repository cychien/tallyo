const numberFormat = new Intl.NumberFormat("zh-TW");

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? "–" : numberFormat.format(value);
}

/** A share or rate stored as a fraction (0.162 → "16.2%"). */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? "–" : `${(value * 100).toFixed(digits)}%`;
}

const WHOLE_UNIT_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

/** NT$ for TWD (zh-TW renders a bare $), the zh-TW form (US$, ￥...) for the rest. */
export function formatMoney(value: number | null | undefined, currency: string): string {
  if (value === null || value === undefined) return "–";
  const digits = WHOLE_UNIT_CURRENCIES.has(currency) ? 0 : 2;
  if (currency === "TWD") return `NT$${new Intl.NumberFormat("zh-TW", { maximumFractionDigits: digits }).format(value)}`;
  return new Intl.NumberFormat("zh-TW", { style: "currency", currency, maximumFractionDigits: digits }).format(value);
}

/** Chart axes: 12,000 → "1.2 萬", 100,000,000 → "1 億". */
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e8) return `${trim(value / 1e8)} 億`;
  if (abs >= 1e4) return `${trim(value / 1e4)} 萬`;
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
  return new Date(iso).toLocaleDateString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** "11/7" for a YYYY-MM-DD or ISO instant. */
export function formatShortDate(value: string): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return year && month && day ? `${month}/${day}` : value;
}

/** "10月9日" for a YYYY-MM-DD. */
export function formatMonthDay(value: string): string {
  const [, month, day] = value.slice(0, 10).split("-").map(Number);
  return `${month}月${day}日`;
}

export function formatRelative(iso: string | number, now = Date.now()): string {
  const at = typeof iso === "number" ? iso : Date.parse(iso);
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return `${seconds} 秒前`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分鐘前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小時前`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "昨天";
  if (days < 7) return `${days} 天前`;
  if (days < 30) return `${Math.floor(days / 7)} 週前`;
  if (days < 365) return `${Math.floor(days / 30)} 個月前`;
  return formatDate(new Date(at).toISOString());
}

/** A median step time: "6 分鐘", "3 小時", "2 天". */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "–";
  if (seconds < 60) return `${Math.round(seconds)} 秒`;
  const minutes = seconds / 60;
  if (minutes < 60) return `${Math.round(minutes)} 分鐘`;
  const hours = minutes / 60;
  if (hours < 48) return `${Math.round(hours)} 小時`;
  return `${Math.round(hours / 24)} 天`;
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

const ERROR_TEXT: Readonly<Record<string, string>> = {
  unauthenticated: "請先登入",
  forbidden: "你沒有權限執行這個動作",
  not_found: "找不到這個項目，可能已被刪除",
  invalid_input: "內容有誤，請檢查後再試一次",
};

const HAS_CJK = /[\u3400-\u9fff]/;

/**
 * What to tell a person about a failed action. Actions word their errors in English for agents;
 * a person reads them by code in zh-TW, unless the message is already written in Chinese.
 */
export function errorMessage(error: unknown): string {
  if (!(error instanceof Error)) return "發生錯誤，請再試一次";
  if (HAS_CJK.test(error.message)) return error.message.replace(/。$/, "");
  if (error instanceof TypeError) return "連不上伺服器，請檢查網路後再試一次";
  const code = (error as { readonly code?: unknown }).code;
  return (typeof code === "string" && ERROR_TEXT[code]) || "發生錯誤，請再試一次";
}
