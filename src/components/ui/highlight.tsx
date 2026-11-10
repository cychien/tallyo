import type { ReactNode } from "react";

/** A highlighter stroke behind words in a page's question-style heading. */
export function Highlight({ children }: { readonly children: ReactNode }) {
  return <mark className="rounded-[5px] bg-sand/20 px-1.5 py-0.5 text-ink box-decoration-clone">{children}</mark>;
}
