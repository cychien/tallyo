import { Share08Icon, SourceCodeIcon } from "@hugeicons/core-free-icons";
import { useMemo } from "react";

import { DEFAULT_OPTIONS, type WidgetKind, type WidgetSpec } from "../../../embeds/types.js";
import { Icon } from "../../components/icon.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { samplePayload } from "./demo.js";
import { widgetName } from "./labels.js";
import { WidgetPreview } from "./widget-preview.js";

const m = messages({ "zh-TW": { embed: "嵌入{name}", share: "分享{name}" }, en: { embed: "Embed {name}", share: "Share {name}" } });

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

export function defaultSpec(kind: WidgetKind): WidgetSpec {
  return { kind, options: DEFAULT_OPTIONS[kind] } as WidgetSpec;
}

export function Gallery({ site, accent, onEmbed, onShare }: { readonly site: { readonly name: string; readonly domain: string }; readonly accent: string; readonly onEmbed: (kind: WidgetKind) => void; readonly onShare: (kind: WidgetKind) => void }) {
  const now = useMemo(() => new Date(), []);
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {CARDS.map(({ kind, wide }) => (
        <section
          key={kind}
          aria-label={widgetName(kind)}
          className={cx(
            "relative grid h-[280px] place-items-center overflow-hidden rounded-card bg-[repeating-linear-gradient(135deg,#f6f4ef_0_10px,#f3f1eb_10px_20px)] px-5 pt-12 pb-6 shadow-[0_0_0_1px_rgb(28_27_25/0.07)]",
            wide && "md:col-span-2",
          )}
        >
          <div className="absolute top-3.5 right-3.5 flex gap-2.5">
            <button type="button" title={m("embed", { name: widgetName(kind) })} aria-label={m("embed", { name: widgetName(kind) })} onClick={() => onEmbed(kind)} className="grid text-faint transition-colors outline-none hover:text-ink-2 focus-visible:text-ink-2">
              <Icon icon={SourceCodeIcon} size={16} />
            </button>
            <button type="button" title={m("share", { name: widgetName(kind) })} aria-label={m("share", { name: widgetName(kind) })} onClick={() => onShare(kind)} className="grid text-faint transition-colors outline-none hover:text-ink-2 focus-visible:text-ink-2">
              <Icon icon={Share08Icon} size={16} />
            </button>
          </div>
          <WidgetPreview payload={samplePayload(kind, site, accent, now)} />
        </section>
      ))}
    </div>
  );
}
