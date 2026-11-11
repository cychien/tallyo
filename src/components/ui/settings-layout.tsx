import { createLink } from "@tanstack/react-router";
import { type AnchorHTMLAttributes, forwardRef, type MouseEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { cx } from "../../lib/cx.js";

/**
 * A settings area: the section nav on the left and the pane on the right. When the page column is
 * narrow the nav becomes a sticky row of tabs above the pane.
 */
export function SettingsSplit({ nav, children }: { readonly nav: ReactNode; readonly children: ReactNode }) {
  return (
    <div className="grid items-start gap-4 @4xl/main:grid-cols-[196px_minmax(0,1fr)] @4xl/main:gap-10">
      {nav}
      <div className="grid max-w-[780px] min-w-0 gap-5">{children}</div>
    </div>
  );
}

export function SettingsNav({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const stuck = useStuck(ref);
  return (
    <nav
      ref={ref}
      aria-label={label}
      data-stuck={stuck || undefined}
      className="sticky top-0 z-10 -mx-4 -mt-3 flex gap-1 overflow-x-auto bg-paper px-4 py-2 transition-shadow duration-200 data-stuck:shadow-[0_1px_0_var(--color-line-2)] @3xl/main:-mx-8 @3xl/main:px-8 [scrollbar-width:none] @4xl/main:top-[22px] @4xl/main:mt-0 @4xl/main:mr-0 @4xl/main:-ml-2.5 @4xl/main:grid @4xl/main:gap-px @4xl/main:overflow-visible @4xl/main:bg-transparent @4xl/main:p-0 @4xl/main:data-stuck:shadow-none"
    >
      {children}
    </nav>
  );
}

/** Whether the tabs have stuck to the top of the page's scroller, with the content passing under them. */
function useStuck(ref: RefObject<HTMLElement | null>): boolean {
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const nav = ref.current;
    const scroller = nav?.closest<HTMLElement>("[data-page-scroller]");
    if (!nav || !scroller) return;
    const update = () => setStuck(scroller.scrollTop > 0 && nav.getBoundingClientRect().top - scroller.getBoundingClientRect().top <= 0.5);
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      scroller.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ref]);
  return stuck;
}

/** A heading in the nav (你的帳號, the organization) and the entries under it; `sub` is a faint second line (a site's domain). */
export function SettingsNavGroup({ leading, label, sub, children }: { readonly leading?: ReactNode; readonly label: ReactNode; readonly sub?: ReactNode; readonly children: ReactNode }) {
  return (
    <div className="contents @4xl/main:grid @4xl/main:gap-px @4xl/main:[&+&]:mt-3.5">
      {sub ? (
        <div className="hidden min-w-0 items-center gap-2.5 px-2.5 pb-1 @4xl/main:flex">
          {leading}
          <span className="grid min-w-0">
            <span className="truncate text-12.5 font-medium text-ink-2">{label}</span>
            <span className="truncate text-12 text-faint">{sub}</span>
          </span>
        </div>
      ) : (
        <div className="hidden h-[30px] min-w-0 items-center gap-2 px-2.5 text-12 font-medium text-mute-2 @4xl/main:flex">
          {leading}
          <span className="truncate">{label}</span>
        </div>
      )}
      {children}
    </div>
  );
}

const ITEM =
  "flex h-8 shrink-0 items-center gap-2 rounded-md px-3 text-13.5 whitespace-nowrap text-mute transition-colors outline-none hover:text-ink focus-visible:shadow-focus data-[status=active]:bg-[#f0eee9] data-[status=active]:font-medium data-[status=active]:text-ink @4xl/main:pr-2.5 @4xl/main:pl-9";

const NavAnchor = forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement>>(function NavAnchor({ className, ...props }, ref) {
  return <a ref={ref} className={cx(ITEM, className)} {...props} />;
});

/** A nav entry that is a route; the router marks the active one. */
export const SettingsNavLink = createLink(NavAnchor);

/** A nav entry that scrolls to a section of the same page. */
export function SettingsNavAnchor({ target, active, onJump, children }: { readonly target: string; readonly active: boolean; readonly onJump?: (target: string) => void; readonly children: ReactNode }) {
  const jump = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onJump?.(target);
    const section = document.getElementById(target);
    if (!section) return;
    const nav = event.currentTarget.closest("nav");
    const tabs = nav !== null && getComputedStyle(nav).display === "flex";
    const offset = tabs ? nav.getBoundingClientRect().height + 16 : 24;
    const scroller = section.closest<HTMLElement>("[data-page-scroller]");
    if (scroller) scroller.scrollTo({ top: section.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - offset, behavior: "smooth" });
    else window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY - offset, behavior: "smooth" });
  };
  return (
    <NavAnchor href={`#${target}`} onClick={jump} data-status={active ? "active" : undefined} aria-current={active ? "location" : undefined}>
      {children}
    </NavAnchor>
  );
}

/** The pane's own title and one line about it. */
export function SettingsPaneHeader({ title, description }: { readonly title: ReactNode; readonly description?: ReactNode }) {
  return (
    <div>
      <h2 className="text-18 font-medium tracking-[-0.015em] text-ink">{title}</h2>
      {description ? <p className="mt-1 text-13.5 leading-[22px] text-mute">{description}</p> : null}
    </div>
  );
}
