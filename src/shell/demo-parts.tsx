import { ArrowRight02Icon, SquareLock02Icon } from "@hugeicons/core-free-icons";

import { AskTallyoMark } from "../agent/ask-mark.js";
import { Icon, type IconData } from "../components/icon.js";
import { buttonClass } from "../components/ui/button.js";
import { Tooltip } from "../components/ui/overlay.js";
import { DEMO_LOCKED_HINT, demoSignUpUrl } from "../demo.js";
import { messages } from "../i18n/index.js";
import { cx } from "../lib/cx.js";

const m = messages({
  "zh-TW": { ask: "問 Tallyo", title: "這是 Demo 資料", body: "數字是模擬的，會持續更新。可以隨意瀏覽，但不能修改。", trial: "免費開始使用" },
  "zh-CN": { ask: "问 Tallyo", title: "这是 Demo 数据", body: "数据为模拟生成，会持续更新。可以随意浏览，但无法修改。", trial: "免费开始使用" },
  en: { ask: "Ask Tallyo", title: "This is demo data", body: "The numbers are simulated and keep updating. Look around freely; nothing can be changed.", trial: "Start for free" },
});

/** A sidebar page the demo does not open: shown, so a visitor sees it exists, but not a link. */
export function DemoLockedItem({ icon, label, collapsed, className }: { readonly icon: IconData; readonly label: string; readonly collapsed: boolean; readonly className: string }) {
  return (
    <Tooltip content={DEMO_LOCKED_HINT} side="right">
      <span aria-disabled className={cx(className, "cursor-default text-mute-2 hover:bg-transparent", collapsed && "justify-center px-0")}>
        <Icon icon={icon} size={18} />
        {collapsed ? null : (
          <>
            <span className="truncate">{label}</span>
            <Icon icon={SquareLock02Icon} size={13} className="ml-auto text-faint" />
          </>
        )}
      </span>
    </Tooltip>
  );
}

/** 問 Tallyo in the demo's page header: there, but locked. */
export function DemoAskTallyo() {
  return (
    <Tooltip content={DEMO_LOCKED_HINT} side="bottom">
      <span aria-disabled className="btn-secondary-fill inline-flex h-8 shrink-0 cursor-default items-center gap-[5px] rounded-[9px] pr-[9px] pl-1.5 text-13 font-medium text-mute">
        <AskTallyoMark />
        {m("ask")}
        <Icon icon={SquareLock02Icon} size={13} className="text-faint" />
      </span>
    </Tooltip>
  );
}

/** Where the account menu sits in the app: what this is, and the way to get one's own. */
export function DemoCard({ collapsed }: { readonly collapsed: boolean }) {
  if (collapsed) return null;
  return (
    <div className="grid gap-2.5 rounded-lg bg-white/70 p-3 shadow-raised">
      <div className="grid gap-0.5">
        <b className="text-13 font-medium text-ink">{m("title")}</b>
        <p className="text-12 leading-[18px] text-mute-2">{m("body")}</p>
      </div>
      <a href={demoSignUpUrl()} target="_top" className={buttonClass({ variant: "primary", size: "sm", className: "w-full" })}>
        {m("trial")}
        <Icon icon={ArrowRight02Icon} />
      </a>
    </div>
  );
}
