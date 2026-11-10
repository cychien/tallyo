import type { ReactNode } from "react";

/** The top of a tabbed distribution card: the tab strip (or a title) on the left, the metric picker on the right. */
export function CardBar({ children, end }: { readonly children: ReactNode; readonly end?: ReactNode }) {
  return (
    <div className="flex min-h-[46px] flex-wrap items-center gap-2 px-3.5 pt-3 pb-1.5">
      <div className="min-w-0">{children}</div>
      {end ? <div className="ml-auto flex items-center">{end}</div> : null}
    </div>
  );
}

export function CardTitle({ children }: { readonly children: ReactNode }) {
  return <h2 className="h-7 px-0.5 text-13.5 leading-7 font-medium text-ink">{children}</h2>;
}
