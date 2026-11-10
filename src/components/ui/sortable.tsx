import { DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useRef, useState } from "react";

import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

interface Drag {
  readonly from: number;
  readonly to: number;
  readonly offset: number;
  readonly startY: number;
  readonly rects: readonly DOMRect[];
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/**
 * Reordering a vertical list by dragging a handle, or with the arrow keys on it. The dragged
 * row follows the pointer and the others slide aside; the order changes once, on release.
 */
export function useSortable<T>(items: readonly T[], onReorder: (items: T[]) => void) {
  const rows = useRef<(HTMLElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);

  const targetOf = (from: number, offset: number, rects: readonly DOMRect[]): number => {
    const dragged = rects[from]!;
    const center = dragged.top + offset + dragged.height / 2;
    return rects.filter((rect, index) => index !== from && rect.top + rect.height / 2 < center).length;
  };

  const rowStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) return { transform: `translateY(${drag.offset}px)`, position: "relative", zIndex: 10 };
    const dragged = drag.rects[drag.from]!;
    const next = drag.rects[1];
    const gap = next ? next.top - drag.rects[0]!.bottom : 0;
    const shift = dragged.height + gap;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return { transform: `translateY(${-shift}px)`, transition: "transform 150ms" };
    if (drag.from > drag.to && index >= drag.to && index < drag.from) return { transform: `translateY(${shift}px)`, transition: "transform 150ms" };
    return { transition: "transform 150ms" };
  };

  const rowProps = (index: number) => ({
    ref: (element: HTMLElement | null) => {
      rows.current[index] = element;
    },
    style: rowStyle(index),
    "data-dragging": drag?.from === index ? "" : undefined,
  });

  const handleProps = (index: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || items.length < 2) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const rects = items.map((_, i) => rows.current[i]?.getBoundingClientRect() ?? new DOMRect());
      setDrag({ from: index, to: index, offset: 0, startY: event.clientY, rects });
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!drag) return;
      const offset = event.clientY - drag.startY;
      setDrag({ ...drag, offset, to: targetOf(drag.from, offset, drag.rects) });
    },
    onPointerUp: () => {
      if (drag && drag.to !== drag.from) onReorder(moveItem(items, drag.from, drag.to));
      setDrag(null);
    },
    onPointerCancel: () => setDrag(null),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const to = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : null;
      if (to === null || to < 0 || to >= items.length) return;
      event.preventDefault();
      onReorder(moveItem(items, index, to));
      requestAnimationFrame(() => rows.current[to]?.querySelector<HTMLElement>("[data-drag-handle]")?.focus());
    },
  });

  return { rowProps, handleProps, dragging: drag !== null };
}

/** The six-dot grip a sortable row is dragged by. */
export function DragHandle({ label, className, ...props }: ReturnType<ReturnType<typeof useSortable>["handleProps"]> & { readonly label: string; readonly className?: string | undefined }) {
  return (
    <button
      type="button"
      data-drag-handle=""
      aria-label={label}
      title={label}
      className={cx("grid h-7 w-4 shrink-0 cursor-grab touch-none place-items-center rounded-xs text-ghost outline-none hover:text-mute-2 focus-visible:shadow-focus active:scale-none active:cursor-grabbing", className)}
      {...props}
    >
      <Icon icon={DragDropVerticalIcon} size={14} strokeWidth={2.4} />
    </button>
  );
}
