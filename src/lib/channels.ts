import { sourceName as sourceNameIn, type SourceParts } from "../../ingest/source-names.js";
import { locale } from "../i18n/index.js";

/**
 * Display of the ingest channel groups (ingest/vocabulary.ts CHANNELS) and of the `source`
 * dimension, whose values are "<referrer domain> · <channel>" or just "<channel>".
 */
const CHANNEL_COLORS: Readonly<Record<string, string>> = {
  "Organic Search": "#2F6B55",
  Direct: "#A3A098",
  "Paid Social": "#D19235",
  Email: "#4A78B8",
  "Organic Social": "#8E4F72",
  "Paid Search": "#B4622D",
  "Organic Video": "#5E7A6E",
  Referral: "#4D6178",
  AI: "#6B8F3A",
  "Paid Video": "#C47A3A",
  Display: "#9A7448",
  "Paid Shopping": "#B5893A",
  "Organic Shopping": "#3F7C62",
  "Cross-network": "#7A6A9B",
  "Paid Other": "#A8673F",
  Affiliates: "#5A8FA0",
  SMS: "#6E7FA8",
  "Mobile Push": "#8A6E9B",
  Unassigned: "#C9C5BC",
};

export function channelColor(channel: string): string {
  return CHANNEL_COLORS[channel] ?? "#8A877F";
}

export { parseSource, type SourceParts } from "../../ingest/source-names.js";

/** A source row's headline in the app's language. */
export function sourceName(parts: SourceParts): string {
  return sourceNameIn(parts, locale);
}
