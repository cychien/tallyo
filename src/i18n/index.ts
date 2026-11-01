import { zhTW } from "./zh-TW.js";

/**
 * D28: Traditional Chinese first, structured for more locales. Keys are the English phrase's id;
 * a missing key falls back to the key itself so a gap is visible, not blank. Dimension and metric
 * keys mirror the analytics catalog (`dimension.<name>`, `metric.<name>`, `attribution.<model>`);
 * `{name}` placeholders take `values`.
 */
export type MessageKey = keyof typeof zhTW;

export function t(
  key: MessageKey | (string & {}),
  values?: Readonly<Record<string, string | number>>,
): string {
  const message = (zhTW as Readonly<Record<string, string>>)[key] ?? key;
  if (!values) return message;
  return message.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
}
