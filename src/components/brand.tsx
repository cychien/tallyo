import markUrl from "../assets/brand/mark.webp";
import wordmarkUrl from "../assets/brand/wordmark.svg";

/**
 * The logo's two parts. The mark is a hashed file that index.html preloads, so it arrives with the
 * entry script; the wordmark is small enough that the build inlines it.
 */
export function Mark({ className }: { readonly className?: string | undefined }) {
  return <img src={markUrl} alt="" className={className} />;
}

export function Wordmark({ className }: { readonly className?: string | undefined }) {
  return <img src={wordmarkUrl} alt="Tallyo" className={className} />;
}
