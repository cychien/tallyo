import { Cancel01Icon } from "@hugeicons/core-free-icons";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

const m = messages({ "zh-TW": { remove: "從圖表移除 {label}" }, "zh-CN": { remove: "从图表移除 {label}" }, en: { remove: "Remove {label} from the chart" } });

export interface SeriesChip {
  readonly key: string;
  readonly label: string;
  readonly color: string;
}

/** The series a comparison chart draws, as color-keyed chips; each one's × takes it off the chart. */
export function SeriesChips({ series, onRemove, className }: { readonly series: readonly SeriesChip[]; readonly onRemove: (key: string) => void; readonly className?: string | undefined }) {
  return (
    <ul className={cx("flex min-w-0 flex-wrap gap-1.5", className)}>
      {series.map((item) => (
        <li key={item.key} className="flex h-[26px] max-w-full min-w-0 items-center gap-1.5 rounded-[7px] bg-well pr-1 pl-[9px] text-12.5 font-medium text-ink">
          <i className="size-2 shrink-0 rounded-[2px]" style={{ background: item.color }} />
          <span className="min-w-0 truncate">{item.label}</span>
          <button
            type="button"
            aria-label={m("remove", { label: item.label })}
            onClick={() => onRemove(item.key)}
            className="grid size-[18px] shrink-0 place-items-center rounded-[5px] text-faint hover:bg-white hover:text-ink-2"
          >
            <Icon icon={Cancel01Icon} size={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The six series colors of comparison charts, in the order series are added. */
export const SERIES_COLORS = [
  "var(--color-series-1)",
  "var(--color-series-2)",
  "var(--color-series-3)",
  "var(--color-series-4)",
  "var(--color-series-5)",
  "var(--color-series-6)",
] as const;
