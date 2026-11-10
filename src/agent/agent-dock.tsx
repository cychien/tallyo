import { useAgentConfirmations, useAgentView } from "@parlor/client/react";
import { ArtificialIntelligence05Icon } from "@hugeicons/core-free-icons";
import { lazy, startTransition, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";

import { Icon } from "../components/icon.js";
import { cx } from "../lib/cx.js";
import "./agent.css";
import { sidebarView, useSidebarView } from "./sidebar-view.js";
import { agentPanel } from "./views.js";

const AgentSidebar = lazy(() => import("./agent-sidebar.js"));

export function toggleAgent(): void {
  startTransition(() => sidebarView.set({ open: !sidebarView.get().open }));
}

export function closeAgent(): void {
  sidebarView.set({ open: false });
}

/** The 問 Tallyo button in every page header: opens and closes the right-hand agent panel. */
export function AskTallyoButton({ className }: { readonly className?: string | undefined }) {
  const { open } = useSidebarView();
  const pending = useAgentConfirmations().length;
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls="agent-dock"
      aria-label={pending > 0 ? `問 Tallyo，${pending} 項待核准` : undefined}
      onClick={toggleAgent}
      className={cx(
        "inline-flex h-8 shrink-0 items-center gap-[5px] rounded-[9px] px-[11px] text-13 font-medium transition-colors",
        open ? "bg-brand-soft text-brand-ink shadow-[inset_0_0_0_1px_var(--color-brand-line)]" : "btn-secondary-fill text-ink",
        className,
      )}
    >
      <Icon icon={ArtificialIntelligence05Icon} size={15} className="pixel-center text-brand" />
      問 Tallyo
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
      {open ? <button type="button" aria-label="關閉 AI 助理" onClick={closeAgent} className="fixed inset-0 z-40 bg-ink/20 active:scale-none lg:hidden" /> : null}
      <aside
        id="agent-dock"
        ref={attach}
        aria-labelledby={titleId}
        data-agent-sidebar
        hidden={!open}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[400px] flex-col bg-white shadow-[-1px_0_0_var(--color-line-3)] max-lg:shadow-dialog lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-[380px] lg:shrink-0 xl:w-[400px]"
      >
        <Suspense fallback={<h2 id={titleId} className="p-4 text-12.5 text-mute-2">AI 助理載入中…</h2>}>
          {everOpened ? <AgentSidebar titleId={titleId} onClose={closeAgent} /> : null}
        </Suspense>
      </aside>
    </>
  );
}
