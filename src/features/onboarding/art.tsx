import type { CSSProperties, ReactNode } from "react";

import { cx } from "../../lib/cx.js";

const RISING = "M-10 619.1 L12 588.8 L34 569.3 L56 564.2 L78 557.5 L100 540.5 L122 536.3 L144 521.8 L166 516.6 L188 497.0 L210 458.8 L232 430.0 L254 412.2 L276 410.2 L298 404.5 L320 382.9 L342 354.6 L364 341.1 L386 320.1 L408 311.6 L430 292.0 L452 276.1 L474 268.8 L496 263.7 L518 237.8 L540 201.5 L562 195.5 L584 187.8 L606 187.7 L628 168.9 L650 140.4";
const BEFORE = "M-10 713.0 L12 680.7 L34 660.9 L56 653.3 L78 654.3 L100 639.4 L122 625.8 L144 615.1 L166 597.8 L188 591.0 L210 551.7 L232 529.9 L254 508.6 L276 495.9 L298 492.2 L320 476.3 L342 435.1 L364 430.3 L386 403.5 L408 393.9 L430 373.2 L452 371.5 L474 351.4 L496 348.7 L518 325.6 L540 298.9 L562 277.1 L584 276.8 L606 278.7 L628 266.6 L650 236.8";

/** The onboarding panel: grid paper with a faint rising trend behind whatever it shows. */
export function GridArt({ compare = true, children }: { readonly compare?: boolean; readonly children?: ReactNode }) {
  return (
    <div className="grid-paper absolute inset-0">
      <svg viewBox="0 0 640 800" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full opacity-[0.32]">
        <defs>
          <linearGradient id="grid-art-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--color-brand)" stopOpacity=".12" />
            <stop offset="1" stopColor="var(--color-brand)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${RISING} L650 800 L-10 800Z`} fill="url(#grid-art-fill)" />
        {compare ? <path d={BEFORE} fill="none" stroke="var(--color-sand)" strokeWidth="3" strokeDasharray="8 8" strokeLinecap="round" /> : null}
        <path d={RISING} fill="none" stroke="#8fb5a2" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {children}
    </div>
  );
}

const GLASS: CSSProperties = {
  background: "linear-gradient(150deg, rgb(255 255 255 / 0.22) 0%, rgb(255 255 255 / 0.03) 38%, rgb(255 255 255 / 0.01) 62%, rgb(255 255 255 / 0.12) 100%)",
  border: "1px solid rgb(255 255 255 / 0.5)",
  boxShadow:
    "inset 0 1px 0 rgb(255 255 255 / 0.95), inset 0 -1px 0 rgb(255 255 255 / 0.5), inset 1px 0 0 rgb(255 255 255 / 0.4), inset -1px 0 0 rgb(255 255 255 / 0.4), 0 0 0 1px rgb(28 27 25 / 0.08), 0 10px 24px -14px rgb(28 27 25 / 0.2), 0 40px 80px -36px rgb(28 27 25 / 0.42)",
  backdropFilter: "blur(2px) saturate(1.3)",
  WebkitBackdropFilter: "blur(2px) saturate(1.3)",
};

/** The frosted frame the panel's cards sit in. */
export function Glass({ className, style, children }: { readonly className?: string | undefined; readonly style?: CSSProperties; readonly children: ReactNode }) {
  return (
    <div className={cx("rounded-[25px] p-[9px]", className)} style={{ ...GLASS, ...style }}>
      {children}
    </div>
  );
}

export function ArtCard({ className, children }: { readonly className?: string | undefined; readonly children: ReactNode }) {
  return <div className={cx("rounded-dialog bg-white shadow-[0_0_0_1px_rgb(28_27_25/0.06),0_1px_2px_rgb(28_27_25/0.05)]", className)}>{children}</div>;
}

/** A card's small heading with a count: "網站 3". */
export function ArtSection({ label, count }: { readonly label: string; readonly count: number }) {
  return (
    <div className="flex items-center gap-[7px] px-4 pt-[13px] pb-1.5 text-11.5 font-medium text-faint">
      {label}
      <span className="rounded-full bg-well px-1.5 text-10.5 text-mute-2">{count}</span>
    </div>
  );
}

/** Centers its content in the panel, scaled down as a whole when the panel is narrow. */
export function ArtStage({ width, children }: { readonly width: number; readonly children: ReactNode }) {
  return (
    <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 scale-80 @[37.5rem]/art:scale-90 @[42.5rem]/art:scale-100" style={{ width }}>
      {children}
    </div>
  );
}

/** A site or person in a panel card: the mark, a name over a muted line, and what sits at the end. */
export function PreviewRow({ lead, name, sub, children }: { readonly lead: ReactNode; readonly name: string; readonly sub: string; readonly children?: ReactNode }) {
  return (
    <div className="flex items-center gap-[11px] px-4 py-[9px] last:pb-[13px]">
      {lead}
      <div className="min-w-0">
        <b className="block truncate text-13 leading-[18px] font-medium">{name}</b>
        <small className="mt-px block truncate text-11 leading-[15px] text-mute-2">{sub}</small>
      </div>
      {children ? <div className="ml-auto flex items-center gap-2.5">{children}</div> : null}
    </div>
  );
}
