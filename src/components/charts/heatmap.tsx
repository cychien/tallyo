import type { ReactNode } from "react";

import { useHoverTip } from "./hover-tip.js";
import { heatColor } from "./small-charts.js";

/**
 * A grid of cells shaded by value in the heat palette, rows labelled on the left and columns
 * underneath (an empty column label leaves that tick blank). Scrolls sideways rather than
 * squeezing cells below `minCell` px.
 */
export function Heatmap({
  rowLabels,
  columnLabels,
  values,
  renderTip,
  minCell = 14,
  label,
}: {
  readonly rowLabels: readonly string[];
  readonly columnLabels: readonly string[];
  readonly values: readonly (readonly number[])[];
  readonly renderTip?: ((row: number, column: number, value: number, color: string) => ReactNode) | undefined;
  readonly minCell?: number;
  readonly label: string;
}) {
  const { show, hide, tip } = useHoverTip();
  const max = Math.max(0, ...values.flat());
  const columns = columnLabels.length;
  const template = { gridTemplateColumns: `40px repeat(${columns}, minmax(${minCell}px, 1fr))` };
  return (
    <div className="overflow-x-auto">
      <div role="img" aria-label={label} className="grid gap-[3px]" style={{ ...template, minWidth: 40 + columns * (minCell + 3) }}>
        {rowLabels.map((rowLabel, row) => (
          <div key={rowLabel} className="contents">
            <span className="flex items-center text-12 text-mute-2">{rowLabel}</span>
            {Array.from({ length: columns }, (_, column) => {
              const value = values[row]?.[column] ?? 0;
              const color = heatColor(max > 0 ? value / max : 0);
              return (
                <i
                  key={column}
                  className="h-6 cursor-pointer rounded-[4px] hover:outline-[1.5px] hover:-outline-offset-1 hover:outline-ink hover:outline-solid"
                  style={{ background: color }}
                  onMouseMove={renderTip ? (event) => show(event, renderTip(row, column, value, color)) : undefined}
                  onMouseLeave={renderTip ? hide : undefined}
                />
              );
            })}
          </div>
        ))}
        <span />
        {columnLabels.map((columnLabel, column) => (
          <span key={column} className="mt-[3px] text-12 text-faint">
            {columnLabel}
          </span>
        ))}
      </div>
      {tip}
    </div>
  );
}
