import { useEffect, useRef, useState } from "react";

/**
 * The section the reader is in: the last one whose top is in the upper part of the window, or the
 * last section once the page is scrolled to its end. A jump from the nav holds its section until the
 * reader scrolls themselves, since the last sections can never reach the top.
 */
export function useScrollSpy(ids: readonly string[]): readonly [string, (id: string) => void] {
  const [active, setActive] = useState(ids[0] ?? "");
  const held = useRef(false);
  const key = ids.join(" ");
  useEffect(() => {
    const sections = key.split(" ");
    const update = () => {
      if (held.current) return;
      const line = window.innerHeight * 0.4;
      let current = sections[0]!;
      for (const id of sections) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) current = id;
      }
      const scroller = document.getElementById(sections[0]!)?.closest<HTMLElement>("[data-page-scroller]") ?? document.scrollingElement;
      if (scroller && scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) current = sections.at(-1)!;
      setActive(current);
    };
    const release = () => {
      held.current = false;
    };
    update();
    // Captured, since the page scrolls in an element and element scrolls do not bubble.
    window.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
    for (const event of ["wheel", "touchmove", "keydown"] as const) window.addEventListener(event, release, { passive: true });
    return () => {
      window.removeEventListener("scroll", update, { capture: true });
      window.removeEventListener("resize", update);
      for (const event of ["wheel", "touchmove", "keydown"] as const) window.removeEventListener(event, release);
    };
  }, [key]);
  const hold = (id: string) => {
    held.current = true;
    setActive(id);
  };
  return [active, hold];
}
