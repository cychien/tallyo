import { Alert02Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect } from "react";

import { Button } from "../components/ui/button.js";
import { EmptyState } from "../components/ui/feedback.js";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": { updated: "Tallyo 剛更新，正在重新載入", failed: "畫面載入時出了問題", reload: "重新整理", hint: "重新整理通常就能恢復。如果一直發生，請寫信告訴我們。" },
  "zh-CN": { updated: "Tallyo 刚更新，正在重新加载", failed: "页面加载出错了", reload: "刷新", hint: "刷新通常就能恢复。如果问题持续出现，请发邮件告诉我们。" },
  en: { updated: "Tallyo was just updated. Reloading…", failed: "Something went wrong loading this page", reload: "Reload", hint: "Reloading usually fixes it. If it keeps happening, please email us." },
});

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
        title={stale ? m("updated") : m("failed")}
        action={
          <Button variant="secondary" icon={RefreshIcon} onClick={() => window.location.reload()}>
            {m("reload")}
          </Button>
        }
      >
        {stale ? null : m("hint")}
      </EmptyState>
    </div>
  );
}
