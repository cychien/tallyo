import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Menu01Icon } from "@hugeicons/core-free-icons";
import { useParams, useRouterState } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { AgentDock, AskTallyoButton } from "../agent/agent-dock.js";
import { IconButton } from "../components/ui/button.js";
import { BillingBar, BillingReminder } from "../features/billing/notices.js";
import { NotificationBell } from "../features/notifications/bell.js";
import { EnablePushSheet } from "../features/notifications/enable-sheet.js";
import { TooltipProvider } from "../components/ui/overlay.js";
import { IN_DEMO } from "../demo.js";
import { messages } from "../i18n/index.js";
import { cx } from "../lib/cx.js";
import { warmImagesWhenIdle } from "../lib/warm-images.js";
import { AppSidebar } from "./app-sidebar.js";
import { DemoAskTallyo } from "./demo-parts.js";
import { ON_DEMAND_ART } from "./on-demand-art.js";
import { lastSite, useLastSite, useSidebarCollapsed } from "./preferences.js";

const m = messages({ "zh-TW": { navigation: "導覽", open: "開啟導覽" }, en: { navigation: "Navigation", open: "Open navigation" } });

const DrawerContext = createContext<() => void>(() => {});

/** Where PageHeader renders (above the scrolling area) and the element the page scrolls in. */
const ShellContext = createContext<{ readonly headerSlot: HTMLElement | null; readonly scroller: HTMLElement | null }>({ headerSlot: null, scroller: null });

/** The element app pages scroll in: the page column below its header, not the window. */
export function useScroller(): HTMLElement | null {
  return useContext(ShellContext).scroller;
}

/**
 * Sidebar, page, agent panel. The page column is a container (`@container/main`): pages size
 * their grids against the space left between the two side panels, not the window, since either
 * panel can open or collapse.
 */
export function AppShell({ children }: { readonly children: ReactNode }) {
  const params = useParams({ strict: false }) as { readonly siteId?: string };
  const remembered = useLastSite();
  const siteId = params.siteId ?? remembered;
  const collapsed = useSidebarCollapsed();
  const [drawer, setDrawer] = useState(false);
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  // The page on screen, not the one still loading: a reset before the next page renders would scroll the old one away.
  const pathname = useRouterState({ select: (state) => (state.resolvedLocation ?? state.location).pathname });

  // The window no longer scrolls, so the router's scroll-to-top and #hash jumps happen here.
  useEffect(() => {
    if (!scroller) return;
    const hash = window.location.hash.slice(1);
    const target = hash ? document.getElementById(decodeURIComponent(hash)) : null;
    if (target) target.scrollIntoView();
    else scroller.scrollTop = 0;
  }, [pathname, scroller]);

  useEffect(() => {
    if (params.siteId) lastSite.set(params.siteId);
  }, [params.siteId]);

  useEffect(() => warmImagesWhenIdle(ON_DEMAND_ART), []);

  return (
    <TooltipProvider delay={300}>
      <DrawerContext.Provider value={() => setDrawer(true)}>
        <ShellContext.Provider value={{ headerSlot, scroller }}>
          <div className="flex min-h-dvh">
            <div className="sticky top-0 hidden h-dvh shrink-0 lg:block">
              <AppSidebar siteId={siteId} collapsed={collapsed} />
            </div>
            <BaseDialog.Root open={drawer} onOpenChange={setDrawer}>
              <BaseDialog.Portal>
                <BaseDialog.Backdrop className="fixed inset-0 z-50 bg-ink/30 transition-opacity data-ending-style:opacity-0 data-starting-style:opacity-0 lg:hidden" />
                <BaseDialog.Popup className="fixed inset-y-0 left-0 z-50 shadow-dialog outline-none transition-transform duration-200 data-ending-style:-translate-x-full data-starting-style:-translate-x-full lg:hidden">
                  <BaseDialog.Title className="sr-only">{m("navigation")}</BaseDialog.Title>
                  <AppSidebar siteId={siteId} collapsed={false} inDrawer onNavigate={() => setDrawer(false)} />
                </BaseDialog.Popup>
              </BaseDialog.Portal>
            </BaseDialog.Root>
            <div className="@container/main flex h-dvh min-w-0 flex-1 flex-col">
              {/* Sticky so iOS Safari takes its paper for the status bar instead of blurring the header under it. */}
              <div ref={setHeaderSlot} className="sticky top-0 z-20 shrink-0 bg-paper" />
              {IN_DEMO ? null : <BillingBar />}
              <div ref={setScroller} data-page-scroller="" className="min-h-0 flex-1 overflow-y-auto">
                {children}
              </div>
            </div>
            {IN_DEMO ? null : <AgentDock />}
          </div>
          {IN_DEMO ? null : <EnablePushSheet />}
        </ShellContext.Provider>
      </DrawerContext.Provider>
    </TooltipProvider>
  );
}

/**
 * Every app page's top, above the area the page scrolls in: the menu button on narrow screens, the
 * title (or a picker in its place), then the page's own actions, its freshness, and 問 Tallyo.
 * Rendered into the shell's header slot, so the scrollbar covers only the content; it lines up with Page.
 */
export function PageHeader({ title, actions, status, className }: { readonly title: ReactNode; readonly actions?: ReactNode; readonly status?: ReactNode; readonly className?: string | undefined }) {
  const openDrawer = useContext(DrawerContext);
  const { headerSlot, scroller } = useContext(ShellContext);
  const scrolled = useScrolled(scroller);
  if (!headerSlot) return null;
  return createPortal(
    <header
      data-scrolled={scrolled ? "" : undefined}
      className="border-b border-sidebar-edge bg-paper transition-shadow duration-200 data-scrolled:shadow-[0_1px_3px_rgb(28_27_25/0.05)]"
    >
      <div className={cx("mx-auto flex min-h-[51px] w-full max-w-[1600px] flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-[9px] pb-2 @3xl/main:px-8", className)}>
        <IconButton icon={Menu01Icon} label={m("open")} onClick={openDrawer} className="-ml-1.5 lg:hidden" />
        <div className="flex min-w-0 grow items-center gap-3 pb-px text-15 font-semibold tracking-[-0.01em] text-ink [&_h1]:truncate">{typeof title === "string" ? <h1>{title}</h1> : title}</div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          {actions}
          {status ? <span className="hidden text-12.5 text-mute-2 @2xl/main:inline">{status}</span> : null}
          <span className="flex items-center gap-1.5">
            {IN_DEMO ? (
              <DemoAskTallyo />
            ) : (
              <>
                <NotificationBell />
                <BillingReminder />
                <AskTallyoButton />
              </>
            )}
          </span>
        </div>
      </div>
    </header>,
    headerSlot,
  );
}

/** Whether the page has scrolled under the header, which then lifts off it with a shadow. */
function useScrolled(scroller: HTMLElement | null): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (!scroller) return;
    const update = () => setScrolled(scroller.scrollTop > 0);
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    return () => scroller.removeEventListener("scroll", update);
  }, [scroller]);
  return scrolled;
}

/** The padded page column every app page renders into. */
export function Page({ children, className }: { readonly children: ReactNode; readonly className?: string | undefined }) {
  return <main className={cx("mx-auto w-full max-w-[1600px] px-4 pt-5 pb-12 @3xl/main:px-8", className)}>{children}</main>;
}
