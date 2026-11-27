/**
 * The words events are made of, shared by the script, the collect Worker, the pipeline and the
 * query model, so a name the collector accepts is a name a goal or filter can match.
 */

export const PAGEVIEW_EVENT = "$pageview";
export const IDENTIFY_EVENT = "$identify";
export const RESERVED_EVENTS = [PAGEVIEW_EVENT, IDENTIFY_EVENT] as const;

/** Custom event names: no leading `$`, which is reserved. */
export const EVENT_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.:\-/ ]{0,63}$/;

/**
 * Property keys are flat. The pattern is also what makes a key safe to splice into a ClickHouse
 * JSON subcolumn path, so the query compiler relies on it.
 */
export const PROPERTY_KEY = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

/**
 * D53: an event property with this key identifies the visitor by the address's hash. The script
 * hashes and removes it before sending; the collector does the same for anything that still
 * carries it (the server API, a custom integration), so the raw address is never enqueued.
 */
export const EMAIL_PROPERTY = "email";

/**
 * Landing-URL parameters that tag an entry as an ad click. With utm parameters, they are what
 * starts a new session mid-visit (D51) and what marks a visit as paid (D17).
 */
export const CLICK_ID_PARAMS = [
  "gclid", "gbraid", "wbraid", "dclid", "fbclid", "msclkid", "ttclid", "twclid", "li_fat_id", "yclid",
] as const;

export const MAX_PROPERTIES = 30;
export const MAX_PROPERTY_VALUE_LENGTH = 500;
export const MAX_DISTINCT_ID_LENGTH = 200;
export const MAX_ORDER_ID_LENGTH = 128;

/** GA4-like default channel group (D17), in the order rules are tried. */
export const CHANNELS = [
  "Cross-network",
  "Paid Shopping",
  "Paid Search",
  "Paid Social",
  "Paid Video",
  "Display",
  "Paid Other",
  "Organic Shopping",
  "Organic Search",
  "Organic Social",
  "Organic Video",
  "AI",
  "Email",
  "Affiliates",
  "SMS",
  "Mobile Push",
  "Referral",
  "Direct",
  "Unassigned",
] as const;
export type Channel = (typeof CHANNELS)[number];

/** Direct is the one channel last non-direct attribution skips. */
export const DIRECT: Channel = "Direct";

/**
 * Currencies a revenue event may use: those the FX provider publishes a daily rate for. An event
 * in any other currency is rejected at collection, so every stored amount converts.
 */
export const CURRENCIES = [
  "TWD", "USD", "JPY", "HKD", "CNY", "SGD", "MYR", "KRW", "EUR", "GBP", "AUD", "CAD", "THB",
] as const;
export type Currency = (typeof CURRENCIES)[number];

/** How much of a page's title is kept: enough for any real title, bounded for storage. */
export const PAGE_TITLE_MAX = 200;
