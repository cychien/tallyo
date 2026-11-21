import { useLayoutEffect, useRef, useState } from "react";

import { cx } from "../../lib/cx.js";

const TAG = "flex h-[18px] shrink-0 items-center rounded-[5px] bg-well px-1.5 text-11 text-ink-2";

/** Tags on one line: as many as fit, then +N. Hidden tags stay laid out (invisible, clipped) so the column keeps asking for room to show them all. */
export function TagRow({ tags }: { readonly tags: readonly string[] }) {
  const row = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(tags.length);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const fit = () => {
      const items = [...element.querySelectorAll<HTMLElement>("[data-tag]")];
      const more = element.querySelector<HTMLElement>("[data-more]");
      const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
      const room = element.clientWidth;
      const widths = items.map((item) => item.offsetWidth);
      const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
      if (total <= room) return setShown(widths.length);
      let used = more?.offsetWidth ?? 0;
      let count = 0;
      while (count < widths.length && used + widths[count]! + gap <= room) used += widths[count++]! + gap;
      setShown(count);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tags]);
  const hidden = tags.slice(shown);
  return (
    <span ref={row} className="flex h-[18px] min-w-6 shrink-[999] flex-wrap items-center gap-1 overflow-hidden">
      {tags.map((tag, index) => (
        <span key={tag} data-tag className={cx(TAG, index >= shown && "invisible")} style={{ order: index < shown ? 0 : 2 }}>
          {tag}
        </span>
      ))}
      <span data-more title={hidden.join("、")} className={cx(TAG, "text-mute-2", hidden.length === 0 && "invisible")} style={{ order: hidden.length > 0 ? 1 : 3 }}>
        +{Math.max(1, hidden.length)}
      </span>
    </span>
  );
}
