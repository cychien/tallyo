import { useEffect } from "react";

/**
 * On phones every menu, popover, select and dialog is a sheet (styles/sheet.css); this makes them move
 * like an app's: drag one down to close it, pull it up and it stretches and springs back. A drag starts
 * only where it cannot mean scrolling: on a part that does not scroll, or on a list already at its top
 * and pulled down. A sheet closes the way Escape closes it, so each popup keeps its own close logic.
 */

const PHONE = "(max-width: 639px)";
const NOT_DRAGGABLE = "input, textarea, select, [contenteditable], [role='slider'], [data-sheet-no-drag]";
const BACKDROP = "[data-sheet-backdrop], [data-sheet-shade]";
/** Movement before a touch counts as a drag (or a horizontal swipe, left alone). */
const SLOP_PX = 6;

interface Drag {
  readonly sheet: HTMLElement;
  readonly backdrop: HTMLElement | null;
  readonly scroller: HTMLElement | null;
  readonly startX: number;
  startY: number;
  lastY: number;
  lastTime: number;
  /** px per ms, downward positive. */
  velocity: number;
  offset: number;
  active: boolean;
}

/** How far a sheet pulled up by `distance` moves: less and less, like a rubber band. */
export function stretch(distance: number): number {
  return 24 * Math.log1p(distance / 24);
}

/** Whether a released drag closes the sheet: pulled down a good part of its height, or flicked down. */
export function closes(offset: number, velocity: number, height: number): boolean {
  return offset > Math.min(140, height * 0.3) || (velocity > 0.5 && offset > 24);
}

function scrollerOf(target: Element, sheet: HTMLElement): HTMLElement | null {
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element instanceof HTMLElement && element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY)) return element;
    if (element === sheet) break;
  }
  return null;
}

function backdropOf(sheet: HTMLElement): HTMLElement | null {
  for (let element: Element | null = sheet; element; element = element.parentElement) {
    const before = element.previousElementSibling;
    if (before instanceof HTMLElement && before.matches(BACKDROP)) return before;
  }
  return null;
}

function release(drag: Drag): void {
  const { sheet, backdrop } = drag;
  const close = closes(drag.offset, drag.velocity, sheet.offsetHeight);
  sheet.dataset.sheetDrag = close ? "close" : "settle";
  sheet.style.translate = close ? "0 100%" : "";
  if (backdrop) {
    backdrop.style.transition = "";
    backdrop.style.opacity = close ? "0" : "";
  }
  if (close) {
    sheet.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    // A popup that stayed open (it ignores Escape) comes back instead of hiding off screen.
    window.setTimeout(() => {
      if (!sheet.isConnected || sheet.hasAttribute("data-ending-style")) return;
      sheet.dataset.sheetDrag = "settle";
      sheet.style.translate = "";
      if (backdrop) backdrop.style.opacity = "";
    }, 450);
  }
  sheet.addEventListener(
    "transitionend",
    () => {
      if (sheet.dataset.sheetDrag === "settle") delete sheet.dataset.sheetDrag;
    },
    { once: true },
  );
}

export function installSheetGestures(doc: Document): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  const phone = view.matchMedia(PHONE);
  let drag: Drag | null = null;

  const start = (event: TouchEvent) => {
    drag = null;
    if (!phone.matches || event.touches.length !== 1 || !(event.target instanceof Element)) return;
    const sheet = event.target.closest<HTMLElement>("[data-sheet]");
    if (!sheet || event.target.closest(NOT_DRAGGABLE) || sheet.dataset.sheetDrag === "close") return;
    const touch = event.touches[0]!;
    drag = {
      sheet,
      backdrop: backdropOf(sheet),
      scroller: scrollerOf(event.target, sheet),
      startX: touch.clientX,
      startY: touch.clientY,
      lastY: touch.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      offset: 0,
      active: false,
    };
  };

  const move = (event: TouchEvent) => {
    if (!drag || event.touches.length !== 1) return;
    const touch = event.touches[0]!;
    const dy = touch.clientY - drag.startY;
    if (!drag.active) {
      const dx = touch.clientX - drag.startX;
      if (Math.abs(dx) > SLOP_PX && Math.abs(dx) > Math.abs(dy)) {
        drag = null;
        return;
      }
      if (Math.abs(dy) < SLOP_PX) return;
      const scroller = drag.scroller;
      const scrolls = dy > 0 ? scroller !== null && scroller.scrollTop > 0 : scroller !== null;
      if (scrolls) {
        drag = null;
        return;
      }
      drag.active = true;
      drag.startY = touch.clientY;
      drag.sheet.dataset.sheetDrag = "active";
      if (drag.backdrop) drag.backdrop.style.transition = "none";
    }
    event.preventDefault();
    const moved = touch.clientY - drag.startY;
    drag.offset = moved >= 0 ? moved : -stretch(-moved);
    const elapsed = event.timeStamp - drag.lastTime;
    if (elapsed > 0) drag.velocity = (touch.clientY - drag.lastY) / elapsed;
    drag.lastY = touch.clientY;
    drag.lastTime = event.timeStamp;
    drag.sheet.style.translate = `0 ${drag.offset}px`;
    if (drag.backdrop) drag.backdrop.style.opacity = String(Math.max(0, 1 - Math.max(0, drag.offset) / drag.sheet.offsetHeight));
  };

  const end = () => {
    if (drag?.active) release(drag);
    drag = null;
  };

  doc.addEventListener("touchstart", start, { passive: true });
  doc.addEventListener("touchmove", move, { passive: false });
  doc.addEventListener("touchend", end);
  doc.addEventListener("touchcancel", end);
  return () => {
    doc.removeEventListener("touchstart", start);
    doc.removeEventListener("touchmove", move);
    doc.removeEventListener("touchend", end);
    doc.removeEventListener("touchcancel", end);
  };
}

export function useSheetGestures(): void {
  useEffect(() => installSheetGestures(document), []);
}
