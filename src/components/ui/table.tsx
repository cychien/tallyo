import { ArrowDown02Icon, ArrowUp02Icon } from "@hugeicons/core-free-icons";
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";

import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

/**
 * The data table every report uses: muted 36px header, 44px rows, numbers right-aligned.
 * It scrolls sideways inside its card when the content column is narrow.
 */
export function Table({ className, children, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className={cx("w-full border-collapse text-13.5", className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export function Th({ align = "right", className, ...props }: ThHTMLAttributes<HTMLTableCellElement> & { readonly align?: "left" | "right" | "center" }) {
  return (
    <th
      className={cx(
        "h-9 border-b border-line-2 px-3 text-11.5 font-medium whitespace-nowrap text-mute-2 first:pl-[18px] last:pr-[18px]",
        align === "left" ? "text-left" : align === "center" ? "text-center" : "text-right",
        className,
      )}
      {...props}
    />
  );
}

/** A header cell that sorts the table; the active one is ink with an arrow. */
export function SortTh({ active, order = "desc", onSort, children, align = "right", className }: { readonly active: boolean; readonly order?: "asc" | "desc"; readonly onSort: () => void; readonly children: ReactNode; readonly align?: "left" | "right"; readonly className?: string | undefined }) {
  return (
    <Th align={align} className={className} aria-sort={active ? (order === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={onSort} className={cx("inline-flex items-center gap-0.5 hover:text-ink", active && "font-medium text-ink")}>
        {children}
        {active ? <Icon icon={order === "asc" ? ArrowUp02Icon : ArrowDown02Icon} size={11} strokeWidth={2} /> : null}
      </button>
    </Th>
  );
}

export function Tr({ className, selected, ...props }: HTMLAttributes<HTMLTableRowElement> & { readonly selected?: boolean }) {
  return <tr className={cx("border-b border-line-2 last:border-b-0", selected && "bg-[#faf9f6]", className)} {...props} />;
}

export function Td({ align = "right", className, ...props }: TdHTMLAttributes<HTMLTableCellElement> & { readonly align?: "left" | "right" | "center" }) {
  return (
    <td
      className={cx(
        "h-11 px-3 whitespace-nowrap first:pl-[18px] last:pr-[18px]",
        align === "left" ? "text-left" : align === "center" ? "text-center" : "text-right",
        className,
      )}
      {...props}
    />
  );
}

/** The rank number in the first column. */
export function Rank({ n }: { readonly n: number }) {
  return <span className="inline-block w-4 text-11.5 text-faint">{n}</span>;
}
