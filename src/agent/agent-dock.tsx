import { useAgentConfirmations, useAgentView } from "@parlor/client/react";
import { lazy, startTransition, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";

import { cx } from "../lib/cx.js";
import "./agent.css";
import { messages } from "../i18n/index.js";
import { AskTallyoMark } from "./ask-mark.js";
import { Spinner } from "./icons.js";
import { sidebarView, useSidebarView } from "./sidebar-view.js";
import { agentPanel } from "./views.js";

const m = messages({
  "zh-TW": { ask: "問 Tallyo", pending: "問 Tallyo，{count} 項待核准", close: "關閉問 Tallyo" },
  "zh-CN": { ask: "问 Tallyo", pending: "问 Tallyo，{count} 项待批准", close: "关闭问 Tallyo" },
  en: { ask: "Ask Tallyo", pending: { one: "Ask Tallyo, {count} awaiting approval", other: "Ask Tallyo, {count} awaiting approval" }, close: "Close Ask Tallyo" },
});

const AgentSidebar = lazy(() => import("./agent-sidebar.js"));

export function openAgent(): void {
  startTransition(() => sidebarView.set({ open: true }));
}

export function closeAgent(): void {
  sidebarView.set({ open: false });
}

/** The 問 Tallyo button in every page header: opens the right-hand agent panel, which takes its place while open. */
export function AskTallyoButton({ className }: { readonly className?: string | undefined }) {
  const { open } = useSidebarView();
  const pending = useAgentConfirmations().length;
  if (open) return null;
  return (
    <button
      type="button"
      aria-controls="agent-dock"
      aria-label={pending > 0 ? m("pending", { count: pending }) : undefined}
      onClick={openAgent}
      className={cx("btn-secondary-fill inline-flex h-8 shrink-0 items-center gap-[5px] rounded-[9px] pr-[11px] pl-1.5 text-13 font-medium text-ink transition-colors", className)}
    >
      <AskTallyoMark />
      {m("ask")}
      {pending > 0 ? <span className="rounded-full bg-warn px-1.5 text-11.5 text-white">{pending}</span> : null}
    </button>
  );
}

/**
 * The agent panel docked on the right. On wide screens it takes its own column and the page
 * narrows beside it; below that it slides over the page. It stays mounted once opened so a
 * conversation survives closing it.
 */
export function AgentDock() {
  const titleId = useId();
  const { open } = useSidebarView();
  const region = useRef<HTMLElement | null>(null);
  const [everOpened, setEverOpened] = useState(open);
  const { ref } = useAgentView(agentPanel, { get: () => ({ open }) });
  const attach = useCallback(
    (element: HTMLElement | null) => {
      region.current = element;
      ref(element);
    },
    [ref],
  );

  useEffect(() => {
    if (!open) return;
    setEverOpened(true);
    region.current?.querySelector("textarea")?.focus();
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      const focus = document.activeElement;
      if (focus !== document.body && !region.current?.contains(focus)) return;
      event.preventDefault();
      closeAgent();
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [open]);

  return (
    <>
      {open ? <button type="button" aria-label={m("close")} onClick={closeAgent} className="fixed inset-0 z-40 bg-ink/20 active:scale-none lg:hidden" /> : null}
      <aside
        id="agent-dock"
        ref={attach}
        aria-labelledby={titleId}
        data-agent-sidebar
        hidden={!open}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col bg-white max-lg:shadow-dialog lg:border-l lg:border-sidebar-edge lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-[380px] lg:shrink-0 xl:w-[400px]"
      >
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-faint">
              <h2 id={titleId} className="sr-only">
                {m("ask")}
              </h2>
              <Spinner />
            </div>
          }
        >
          {everOpened ? <AgentSidebar titleId={titleId} onClose={closeAgent} /> : null}
        </Suspense>
      </aside>
    </>
  );
}
