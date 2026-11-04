import { type AgentConfirmation, Chat } from "@parlor/client/react";
import type { MouseEvent } from "react";

export function focusComposer(event: MouseEvent<HTMLElement>) {
  event.currentTarget.closest("section")?.querySelector("textarea")?.focus();
}

export function ConfirmationCard({ confirmation }: { readonly confirmation: AgentConfirmation }) {
  const agent = confirmation.origin.name ?? "AI";
  return (
    <Chat.Confirm
      confirmation={confirmation}
      className="rounded-xl bg-white p-3.5 text-[13px] shadow-xs ring-1 ring-amber-300 outline-none"
    >
      <Chat.ConfirmLabel className="text-sm text-zinc-900">
        <span className="font-semibold">{agent}</span> 想要執行{" "}
        <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">{confirmation.action}</code>
      </Chat.ConfirmLabel>
      <p className="mt-1 text-zinc-600">{confirmation.description}</p>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-zinc-500">詳細內容</summary>
        <pre className="mt-1 overflow-x-auto rounded-md bg-zinc-50 p-2 font-mono text-[11px]">
          {JSON.stringify(confirmation.input, null, 2)}
        </pre>
      </details>
      <div className="mt-3 flex gap-2">
        <Chat.Approve
          onClick={focusComposer}
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
        >
          核准
        </Chat.Approve>
        <Chat.Decline
          onClick={focusComposer}
          className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
        >
          拒絕
        </Chat.Decline>
      </div>
    </Chat.Confirm>
  );
}
