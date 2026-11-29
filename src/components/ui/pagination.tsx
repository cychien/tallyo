import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

const m = messages({
  "zh-TW": { pagination: "分頁", previous: "上一頁", next: "下一頁" },
  "zh-CN": { pagination: "分页", previous: "上一页", next: "下一页" },
  en: { pagination: "Pagination", previous: "Previous page", next: "Next page" },
});

const BUTTON = "grid h-7 min-w-7 place-items-center rounded-[7px] px-1.5 text-12.5 font-medium text-ink-2 outline-none hover:bg-well focus-visible:shadow-focus disabled:pointer-events-none disabled:text-[#d6d2ca]";

export const PAGE_SIZE = 10;

/** One page of `rows`: `page` clamped to the last page, and the 1-based positions of its first and last rows. */
export function pageOf<Row>(rows: readonly Row[], page: number) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE_SIZE;
  return { pages, current, rows: rows.slice(start, start + PAGE_SIZE), first: start + 1, last: Math.min(start + PAGE_SIZE, rows.length) };
}

/** The pages to show around `page`: all of them when few, else the ends, the neighbours and gaps. */
function pageItems(page: number, pages: number): readonly (number | "gap")[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
  const near = [1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages);
  const sorted = [...new Set(near)].sort((a, b) => a - b);
  return sorted.flatMap((n, index) => (index > 0 && n - sorted[index - 1]! > 1 ? (["gap", n] as const) : [n]));
}

/**
 * A table's footer: what is shown on the left ("第 1–10 個，共 15 個來源"), page buttons on the right.
 * `page` is 1-based; nothing renders on the right when everything fits on one page.
 */
export function Pagination({
  page,
  pages,
  onPage,
  summary,
  className,
}: {
  readonly page: number;
  readonly pages: number;
  readonly onPage: (page: number) => void;
  readonly summary: ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <nav aria-label={m("pagination")} className={cx("flex min-h-12 items-center gap-3 border-t border-line-2 px-[18px] py-2.5 text-12 text-mute-2", className)}>
      <span className="min-w-0">{summary}</span>
      {pages > 1 ? (
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label={m("previous")} className={BUTTON} disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <Icon icon={ArrowLeft01Icon} size={14} />
          </button>
          {pageItems(page, pages).map((item, index) =>
            item === "gap" ? (
              <span key={`gap-${index}`} className="grid h-7 min-w-5 place-items-center text-faint">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-current={item === page ? "page" : undefined}
                onClick={() => onPage(item)}
                className={cx(BUTTON, item === page && "bg-white font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line-3)] hover:bg-white")}
              >
                {item}
              </button>
            ),
          )}
          <button type="button" aria-label={m("next")} className={BUTTON} disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <Icon icon={ArrowRight01Icon} size={14} />
          </button>
        </div>
      ) : null}
    </nav>
  );
}
