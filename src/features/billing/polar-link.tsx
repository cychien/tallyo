import polarPreview from "../../assets/brand/polar-og.webp";
import polarMark from "../../assets/brand/polar.svg?inline";
import { LinkPreview } from "../../components/ui/overlay.js";

/** Polar, our merchant of record, by mark and name: a link to its site that previews it as its own pages unfurl. */
export function PolarLink() {
  return (
    <LinkPreview
      href="https://polar.sh/"
      className="inline-flex items-center gap-1 align-top font-medium text-ink-2 hover:text-ink"
      preview={
        <>
          <img src={polarPreview} alt="" width={640} height={360} className="aspect-video w-full object-cover" />
          <div className="grid gap-1 border-t border-line-2 px-3.5 pt-3 pb-3.5">
            <span className="flex items-center gap-1.5 text-12 text-mute-2">
              <img src={polarMark} alt="" className="size-3 shrink-0" />
              polar.sh
            </span>
            <b className="text-13 font-medium text-ink">Polar — A billing platform for the intelligence era</b>
            <p className="line-clamp-3 text-12 text-mute-2">
              Polar is the Merchant of Record for developers building AI-era software: payments, subscriptions, and usage-based billing, with global tax handled for you.
            </p>
          </div>
        </>
      }
    >
      <img src={polarMark} alt="" className="size-3.5 shrink-0" />
      <span className="underline decoration-line-4 decoration-dashed underline-offset-[3px]">Polar</span>
    </LinkPreview>
  );
}
