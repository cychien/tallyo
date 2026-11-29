import { Share08Icon, SourceCodeIcon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState } from "react";

import { DEFAULT_OPTIONS, type WidgetKind, type WidgetPayload, type WidgetSpec } from "../../../embeds/types.js";
import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { useLiveSample } from "./demo.js";
import { widgetName } from "./labels.js";
import { WidgetPreview } from "./widget-preview.js";

const m = messages({ "zh-TW": { embed: "嵌入{name}", share: "分享{name}" }, "zh-CN": { embed: "嵌入{name}", share: "分享{name}" }, en: { embed: "Embed {name}", share: "Share {name}" } });

/** The gallery's order; the wide widgets take two columns. */
const CARDS: readonly { readonly kind: WidgetKind; readonly wide?: boolean }[] = [
  { kind: "online" },
  { kind: "pulse" },
  { kind: "map" },
  { kind: "dashboard", wide: true },
  { kind: "feed" },
  { kind: "summary" },
  { kind: "heatmap", wide: true },
];

/**
 * Each card's column span for a grid of `columns`: wide cards take two when there are two or more,
 * and a card left alone before a row's gap (a wide card that does not fit, or the end) grows to fill
 * the row, so no row ends in an empty slot.
 */
export function cardSpans(wide: readonly boolean[], columns: number): number[] {
  const spans = wide.map((isWide) => Math.min(isWide ? 2 : 1, columns));
  let used = 0;
  spans.forEach((span, index) => {
    if (used + span > columns) {
      spans[index - 1]! += columns - used;
      used = 0;
    }
    used = (used + span) % columns;
  });
  if (used > 0) spans[spans.length - 1]! += columns - used;
  return spans;
}

function useColumns(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(3);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry!.contentRect.width;
      setColumns(width >= 960 ? 3 : width >= 560 ? 2 : 1);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, columns];
}

export function defaultSpec(kind: WidgetKind): WidgetSpec {
  return { kind, options: DEFAULT_OPTIONS[kind] } as WidgetSpec;
}

export function Gallery({ site, accent, mark, onEmbed, onShare }: { readonly site: { readonly name: string; readonly domain: string }; readonly accent: string; readonly mark: boolean; readonly onEmbed: (kind: WidgetKind) => void; readonly onShare: (kind: WidgetKind) => void }) {
  const [ref, columns] = useColumns();
  const spans = cardSpans(CARDS.map((card) => card.wide === true), columns);
  return (
    <div ref={ref} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {CARDS.map(({ kind }, index) => (
        <section
          key={kind}
          aria-label={widgetName(kind)}
          style={{ gridColumn: `span ${spans[index]}` }}
          className="relative grid h-[280px] place-items-center overflow-hidden rounded-card bg-[repeating-linear-gradient(135deg,#f6f4ef_0_10px,#f3f1eb_10px_20px)] px-5 pt-12 pb-6 shadow-[0_0_0_1px_rgb(28_27_25/0.07)]"
        >
          <div className="absolute top-3.5 right-3.5 flex gap-2.5">
            <button type="button" title={m("embed", { name: widgetName(kind) })} aria-label={m("embed", { name: widgetName(kind) })} onClick={() => onEmbed(kind)} className="grid text-faint transition-colors outline-none hover:text-ink-2 focus-visible:text-ink-2">
              <Icon icon={SourceCodeIcon} size={16} />
            </button>
            <button type="button" title={m("share", { name: widgetName(kind) })} aria-label={m("share", { name: widgetName(kind) })} onClick={() => onShare(kind)} className="grid text-faint transition-colors outline-none hover:text-ink-2 focus-visible:text-ink-2">
              <Icon icon={Share08Icon} size={16} />
            </button>
          </div>
          <SampleWidget kind={kind} site={site} accent={accent} mark={mark} />
        </section>
      ))}
    </div>
  );
}

/** A card's sample widget, live where its kind is (online, feed). */
function SampleWidget({ kind, site, accent, mark }: { readonly kind: WidgetKind; readonly site: WidgetPayload["site"]; readonly accent: string; readonly mark: boolean }) {
  return <WidgetPreview payload={useLiveSample(kind, site, accent, mark)} />;
}
