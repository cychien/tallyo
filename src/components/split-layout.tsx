import { Link } from "@tanstack/react-router";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { LanguageToggle } from "../i18n/switch.js";
import { Mark, Wordmark } from "./brand.js";
import { LegalLinks } from "./legal.js";
import { cx } from "../lib/cx.js";

/**
 * The bare pages outside the app (sign-in, onboarding, invitations): the logo, a centered form
 * and a footer on the left, a decorative panel on the right that hides on narrow screens.
 */
export function SplitLayout({
  children,
  art,
  footer,
  legal = true,
  formClassName,
}: {
  readonly children: ReactNode;
  readonly art?: ReactNode;
  readonly footer?: ReactNode;
  /** The 隱私權政策 and 服務條款 links; onboarding offers help there instead. */
  readonly legal?: boolean;
  readonly formClassName?: string | undefined;
}) {
  return (
    <div className={cx("min-h-dvh bg-paper", art ? "lg:grid lg:grid-cols-2" : null)}>
      <section className="flex min-h-dvh min-w-0 flex-col px-5 pt-6 pb-5 sm:px-14 sm:pt-10 sm:pb-6">
        <Link to="/" className="flex w-fit items-center gap-[9px] rounded-md">
          <Mark className="size-[30px]" />
          <Wordmark className="h-6" />
        </Link>
        <main className={cx("m-auto w-full max-w-[360px] py-10", formClassName)}>{children}</main>
        <footer className="flex flex-wrap items-center gap-4 text-12 text-faint">
          <span className="mr-auto">© {new Date().getFullYear()} Tallyo</span>
          {legal ? <LegalLinks /> : null}
          {footer}
          <LanguageToggle />
        </footer>
      </section>
      {art ? (
        <aside aria-hidden className="@container/art relative hidden overflow-hidden lg:sticky lg:top-0 lg:block lg:h-dvh">
          {art}
        </aside>
      ) : null}
    </div>
  );
}

export function SplitFooterButton({ className, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={cx("rounded-sm transition-colors hover:text-ink-2", className)} {...props} />;
}

/** The page title and the line under it, as every bare page opens. */
export function SplitHeading({ title, children, className }: { readonly title: ReactNode; readonly children?: ReactNode; readonly className?: string | undefined }) {
  return (
    <div className={className}>
      <h1 className="text-28 leading-[35px] font-semibold tracking-[-0.02em] text-ink">{title}</h1>
      {children ? <p className="mt-2 text-14.5 leading-[23px] text-pretty text-mute">{children}</p> : null}
    </div>
  );
}

/** The small centered line under a form's button: a hint or a link to the other path. */
export function SplitNote({ children, className }: { readonly children: ReactNode; readonly className?: string | undefined }) {
  return <p className={cx("mt-[22px] text-center text-13.5 text-mute [&_a]:font-medium [&_a]:text-brand [&_a:hover]:underline [&_a]:underline-offset-2", className)}>{children}</p>;
}
