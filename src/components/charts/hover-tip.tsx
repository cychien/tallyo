import { type MouseEvent, type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

interface TipState {
  readonly x: number;
  readonly y: number;
  readonly content: ReactNode;
}

/**
 * A dark tooltip that follows the pointer over chart marks that are not Recharts (bar rows, map
 * countries, heatmap cells). Render `tip` once; call `show` on mouse move and `hide` on leave.
 */
export function useHoverTip() {
  const [state, setState] = useState<TipState | null>(null);
  const show = useCallback((event: MouseEvent, content: ReactNode) => setState({ x: event.clientX, y: event.clientY, content }), []);
  const hide = useCallback(() => setState(null), []);
  return { show, hide, tip: state ? <FloatingTip state={state} /> : null };
}

const OFFSET_X = 16;
const OFFSET_Y = 14;

function FloatingTip({ state }: { readonly state: TipState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: state.x + OFFSET_X, top: state.y + OFFSET_Y });
  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const left = state.x + OFFSET_X + box.width > window.innerWidth - 8 ? state.x - OFFSET_X - box.width : state.x + OFFSET_X;
    const top = state.y + OFFSET_Y + box.height > window.innerHeight - 8 ? state.y - OFFSET_Y - box.height : state.y + OFFSET_Y;
    setPosition({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [state.x, state.y, state.content]);
  return createPortal(
    <div ref={ref} role="tooltip" style={position} className="pointer-events-none fixed z-50">
      {state.content}
    </div>,
    document.body,
  );
}

export interface TipRow {
  readonly label: ReactNode;
  readonly value: ReactNode;
  /** A colored square before the label. */
  readonly color?: string | undefined;
  /** A secondary line: muted label, lighter value. */
  readonly muted?: boolean | undefined;
  /** A rule above this row. */
  readonly divided?: boolean | undefined;
}

/** The tooltip card: a title over a rule, then label and value rows. */
export function TipCard({ title, rows }: { readonly title: ReactNode; readonly rows: readonly TipRow[] }) {
  return (
    <div className="min-w-[200px] rounded-lg bg-ink px-3 py-2.5 text-11.5 text-[#f7f4ee] shadow-[0_10px_28px_-10px_rgb(28_27_25/0.55)]">
      <h4 className="mb-1.5 flex items-center gap-[7px] border-b border-ink-2 pb-[7px] text-13 font-medium">{title}</h4>
      {rows.map((row, index) => (
        <div key={index}>
          {row.divided ? <hr className="mt-[7px] mb-0.5 border-ink-2" /> : null}
          <div className={row.muted ? "mt-1 flex items-center gap-2 text-ghost" : "mt-1 flex items-center gap-2"}>
            {row.color ? <i className="size-[9px] shrink-0 rounded-[2px]" style={{ background: row.color }} /> : null}
            {row.label}
            <span className={row.muted ? "ml-auto pl-4 font-medium text-[#f7f4ee]" : "ml-auto pl-4 font-medium"}>{row.value}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
