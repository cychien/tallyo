import { Collapsible } from "@base-ui/react/collapsible";
import { ArrowDown01Icon } from "@hugeicons/core-free-icons";
import type { HTMLAttributes, ReactNode } from "react";

import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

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
      {footer ? <SettingsFooter tone={tone}>{footer}</SettingsFooter> : null}
    </section>
  );
}

function SettingsFooter({ tone, children }: { readonly tone: "default" | "danger"; readonly children: ReactNode }) {
  return (
    <div
      className={cx(
        "surface-noise relative flex min-h-[52px] flex-wrap items-center gap-3 rounded-b-card border-t py-2.5 pr-3 pl-5 text-12.5 text-mute-2",
        tone === "danger" ? "border-[#f5e1de] bg-danger-tint" : "border-line-2 bg-footer",
      )}
    >
      {children}
    </div>
  );
}

/** A settings card closed to its title row until clicked, for pages listing many options. `aside` stays visible beside the title. */
export function CollapsibleSettingsCard({
  title,
  aside,
  children,
  footer,
}: {
  readonly title: ReactNode;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}) {
  return (
    <Collapsible.Root render={<section />} className="min-w-0 scroll-mt-6 rounded-card bg-white shadow-card">
      <h4>
        <Collapsible.Trigger className="group flex w-full items-center gap-3 rounded-card px-5 py-[18px] text-left outline-none active:scale-none focus-visible:shadow-focus">
          <span className="min-w-0 flex-1 text-14.5 font-medium text-ink">{title}</span>
          {aside ? <span className="flex shrink-0 items-center">{aside}</span> : null}
          <Icon icon={ArrowDown01Icon} size={16} className="shrink-0 text-faint transition-transform duration-150 -rotate-90 group-data-[panel-open]:rotate-0" />
        </Collapsible.Trigger>
      </h4>
      <Collapsible.Panel className="h-[var(--collapsible-panel-height)] overflow-hidden transition-[height] duration-150 ease-out data-ending-style:h-0 data-starting-style:h-0 [&[hidden]:not([hidden='until-found'])]:hidden">
        <div className="grid gap-[18px] px-5 pb-5">{children}</div>
        {footer ? <SettingsFooter tone="default">{footer}</SettingsFooter> : null}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}

/** Right-aligned group inside a footer. */
export function FooterEnd({ children }: { readonly children: ReactNode }) {
  return <div className="ml-auto flex items-center gap-2">{children}</div>;
}
