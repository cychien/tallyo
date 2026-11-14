import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "../../lib/cx.js";

export function Card({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={cx("min-w-0 rounded-card bg-white shadow-card", className)} {...props} />;
}

/** A card's title row: title, a muted subtitle, and actions on the right, or on a line of their own from the left when they do not fit. */
export function CardHeader({
  title,
  sub,
  actions,
  className,
}: {
  readonly title: ReactNode;
  readonly sub?: ReactNode;
  readonly actions?: ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <header className={cx("flex min-h-[52px] flex-wrap items-center gap-x-2.5 gap-y-1 px-[18px] py-2", className)}>
      <h2 className="text-14 font-medium text-ink">{title}</h2>
      {sub ? <span className="text-12.5 text-mute-2">{sub}</span> : null}
      {actions ? (
        <>
          <div aria-hidden className="-ml-2.5 grow" />
          <div className="flex items-center gap-2">{actions}</div>
        </>
      ) : null}
    </header>
  );
}

export function CardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx("flex items-center gap-1.5 border-t border-line-2 px-[18px] py-[11px] text-12 text-mute-2 [&_b]:font-medium [&_b]:text-ink-2", className)}
      {...props}
    />
  );
}

/**
 * A settings section: a titled card with an optional body and a footer bar for its save button
 * or notes. `tone="danger"` is the delete section.
 */
export function SettingsCard({
  id,
  title,
  description,
  actions,
  children,
  footer,
  tone = "default",
  className,
}: {
  readonly id?: string | undefined;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly tone?: "default" | "danger";
  readonly className?: string | undefined;
}) {
  return (
    <section
      id={id}
      className={cx(
        "min-w-0 scroll-mt-6 rounded-card bg-white",
        tone === "danger" ? "shadow-[0_0_0_1px_#edd3cf,0_1px_2px_rgb(28_27_25/0.04)]" : "shadow-card",
        className,
      )}
    >
      <div className={cx("flex items-start gap-3 px-5 pt-[18px]", !children && !footer && "pb-[18px]")}>
        <div className="min-w-0">
          <h3 className="text-14.5 font-medium text-ink">{title}</h3>
          {description ? (
            <p className="mt-1 text-13 leading-relaxed text-mute [&_code]:rounded-xs [&_code]:bg-well [&_code]:px-[5px] [&_code]:py-px [&_code]:font-mono [&_code]:text-12 [&_code]:text-ink-2">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? <div className="ml-auto flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="grid gap-[18px] px-5 pt-[18px] pb-5">{children}</div> : footer ? <div className="h-[18px]" /> : null}
      {footer ? (
        <div
          className={cx(
            "surface-noise relative flex min-h-[52px] flex-wrap items-center gap-3 rounded-b-card border-t py-2.5 pr-3 pl-5 text-12.5 text-mute-2",
            tone === "danger" ? "border-[#f5e1de] bg-danger-tint" : "border-line-2 bg-footer",
          )}
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}

/** Right-aligned group inside a footer. */
export function FooterEnd({ children }: { readonly children: ReactNode }) {
  return <div className="ml-auto flex items-center gap-2">{children}</div>;
}
