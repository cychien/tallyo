import { type AgentConfirmation, Chat } from "@parlor/client/react";
import type { MouseEvent } from "react";
import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": { wants: "{agent} 想要執行 {action}", details: "詳細內容", approve: "核准", decline: "拒絕" },
  "zh-CN": { wants: "{agent} 想要运行 {action}", details: "详情", approve: "批准", decline: "拒绝" },
  en: { wants: "{agent} wants to run {action}", details: "Details", approve: "Approve", decline: "Decline" },
});

export function focusComposer(event: MouseEvent<HTMLElement>) {
  event.currentTarget.closest("section")?.querySelector("textarea")?.focus();
}

export function ConfirmationCard({ confirmation }: { readonly confirmation: AgentConfirmation }) {
  const agent = confirmation.origin.name ?? "AI";
  return (
    <Chat.Confirm
      confirmation={confirmation}
      className="rounded-xl bg-white p-3.5 text-13 shadow-xs ring-1 ring-warn-line outline-none"
    >
      <Chat.ConfirmLabel className="text-12.5 text-ink">
        {m.rich("wants", {
          agent: <span className="font-medium">{agent}</span>,
          action: <code className="rounded bg-well px-1 py-0.5 font-mono text-12">{confirmation.action}</code>,
        })}
      </Chat.ConfirmLabel>
      <p className="mt-1 text-mute">{confirmation.description}</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-12 text-mute-2">{m("details")}</summary>
        <pre className="mt-1 overflow-x-auto rounded-md bg-sunk p-2 font-mono text-12">
          {JSON.stringify(confirmation.input, null, 2)}
        </pre>
      </details>
      <div className="mt-3 flex gap-2">
        <Chat.Approve
          onClick={focusComposer}
          className="rounded-md bg-brand px-3 py-1.5 text-12 font-medium text-white hover:bg-brand-edge"
        >
          {m("approve")}
        </Chat.Approve>
        <Chat.Decline
          onClick={focusComposer}
          className="rounded-md border border-line-3 bg-white px-3 py-1.5 text-12 font-medium text-ink hover:bg-sunk"
        >
          {m("decline")}
        </Chat.Decline>
      </div>
    </Chat.Confirm>
  );
}
