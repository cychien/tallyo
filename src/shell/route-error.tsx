import { Alert02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";

import { Button } from "../components/ui/button.js";
import { EmptyState } from "../components/ui/feedback.js";

const RELOADED_AT = "tallyo:chunk-reload";

/** A deploy replaced the code this tab started with, so a page's code is gone from the server. */
function isStaleChunk(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message);
}

/** Reloads once a minute at most, so a chunk that is truly missing cannot loop. */
function reloadForNewDeploy(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOADED_AT, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/** What a page shows when its data or code failed to load: a reload, or after a deploy, the reload itself. */
export function RouteError({ error }: ErrorComponentProps) {
  const stale = isStaleChunk(error);
  useEffect(() => {
    if (stale) reloadForNewDeploy();
    else console.error(error);
  }, [stale, error]);
  return (
    <div className="grid min-h-[60dvh] place-items-center px-6">
      <EmptyState
        icon={Alert02Icon}
        title={stale ? "Tallyo 剛更新，正在重新載入" : "畫面載入時出了問題"}
        action={
          <Button variant="secondary" icon={RefreshIcon} onClick={() => window.location.reload()}>
            重新整理
          </Button>
        }
      >
        {stale ? null : "重新整理通常就能恢復。如果一直發生，請寫信告訴我們。"}
      </EmptyState>
    </div>
  );
}
