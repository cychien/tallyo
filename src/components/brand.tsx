import markUrl from "../assets/brand/mark.webp?inline";
import wordmarkUrl from "../assets/brand/wordmark.svg?inline";

/** The logo's two parts, inlined into the bundle: they paint with the page, not after a request of their own. */
export function Mark({ className }: { readonly className?: string | undefined }) {
  return <img src={markUrl} alt="" className={className} />;
}

export function Wordmark({ className }: { readonly className?: string | undefined }) {
  return <img src={wordmarkUrl} alt="Tallyo" className={className} />;
}
