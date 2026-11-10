import { cx } from "../../lib/cx.js";
import { parseSource, sourceName } from "../../lib/channels.js";
import { ChannelTag } from "./badge.js";

/** A `source` dimension value as a row shows it: the friendly name, then its channel tag. */
export function SourceLabel({ value, withDomain = false, className }: { readonly value: string; readonly withDomain?: boolean; readonly className?: string | undefined }) {
  const parts = parseSource(value);
  const name = sourceName(parts);
  return (
    <span className={cx("flex min-w-0 items-center gap-2", className)} title={parts.domain ?? undefined}>
      <span className="truncate text-ink">
        {name}
        {withDomain && parts.domain && parts.domain !== name ? <span className="ml-1.5 text-mute-2">{parts.domain}</span> : null}
      </span>
      <ChannelTag channel={parts.channel} />
    </span>
  );
}

/** Sources whose friendly name and channel collide with another's (google.com and google.com.tw are both Google). */
export function ambiguousSources(values: readonly string[]): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(sourceText(value), (counts.get(sourceText(value)) ?? 0) + 1);
  return new Set(values.filter((value) => (counts.get(sourceText(value)) ?? 0) > 1));
}

/** "Instagram · Paid Social": a source in one line of plain text, for chips, legends and files. */
export function sourceText(value: string, withDomain = false): string {
  const parts = parseSource(value);
  const name = withDomain && parts.domain ? parts.domain : sourceName(parts);
  return name === parts.channel ? name : `${name} · ${parts.channel}`;
}
