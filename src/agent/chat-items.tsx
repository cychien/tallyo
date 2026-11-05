import type { TurnFailure } from "@parlor/chat";
import {
  type AgentConfirmation,
  Chat,
  type ChatItem,
  useChat,
  useStreamingText,
} from "@parlor/client/react";
import { type ReactNode, useEffect, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { cx } from "../ui.js";
import { ConfirmationCard, focusComposer } from "./confirmation-card.js";
import { CheckIcon, CloseIcon, MinusIcon } from "./icons.js";

type Item = ChatItem<AgentConfirmation>;
type PromptItem = Extract<Item, { kind: "prompt" }>;
type ToolItem = Extract<Item, { kind: "tool" }>;
type AskItem = Extract<Item, { kind: "ask" }>;

export const PRIMARY =
  "inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white enabled:hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40";
export const SECONDARY =
  "inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 enabled:hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40";

/** `latest`: the newest item of a turn still running, the only time its thinking is shown. */
export function ChatItemView({ item, latest }: { readonly item: Item; readonly latest: boolean }) {
  switch (item.kind) {
    case "prompt":
      return <Prompt item={item} />;
    case "reply":
      return (
        <div>
          <Reply text={item.text} streaming={item.streaming} />
          {item.interrupted ? <Meta>已中斷</Meta> : null}
        </div>
      );
    case "reasoning":
      return latest && item.streaming ? <Thought text={item.text} /> : null;
    case "tool":
      return <Tool item={item} />;
    case "plan":
      return (
        <ul className="flex flex-col gap-1 text-xs text-zinc-500">
          {item.entries.map((entry, index) => (
            <li
              key={`${index}:${entry.content}`}
              className={cx(
                "flex min-w-0 items-baseline gap-2",
                entry.status === "in_progress" && "text-zinc-900",
                entry.status === "completed" && "text-zinc-400",
              )}
            >
              <span aria-hidden="true" className="w-3 shrink-0 text-center text-[10px]">
                {PLAN_MARK[entry.status]}
              </span>
              <span className="min-w-0 wrap-anywhere">{entry.content}</span>
            </li>
          ))}
        </ul>
      );
    case "ask":
      return <AskCard item={item} />;
    case "confirm":
      return <ConfirmationCard confirmation={item.confirmation} />;
    case "event":
      if (item.event === "device_pending") return null;
      return (
        <p className="text-center text-xs text-zinc-500">
          {EVENTS[item.event]}
          {item.detail ? `：${item.detail}` : ""}
        </p>
      );
  }
}

const PLAN_MARK = { pending: "○", in_progress: "◐", completed: "●" } as const;

const SHOW_SECONDS_AFTER = 3;

/**
 * Where the next line of a running turn will land: what it is doing, and for how long once
 * that is worth saying. `since` is when the turn started here, kept as it moves line to line.
 */
export function Working({ label, since }: { readonly label: string | undefined; readonly since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - since) / 1000);
  return (
    <div role="status" aria-label={label ?? "準備中"} className="flex h-5 items-center gap-2 text-xs text-zinc-500">
      <span aria-hidden="true" className="flex items-center gap-[3px]">
        {[0, 160, 320].map((delay) => (
          <span key={delay} style={{ animationDelay: `${delay}ms` }} className="agent-dot size-1 rounded-full bg-zinc-500" />
        ))}
      </span>
      {label ? (
        <span>
          {label}
          {seconds >= SHOW_SECONDS_AFTER ? <span className="tabular-nums text-zinc-400"> · {seconds} 秒</span> : null}
        </span>
      ) : null}
    </div>
  );
}

const EVENTS = {
  device_rejected: "這個裝置尚未獲准",
  agent_started: "AI 已啟動",
  agent_exited: "AI 已結束",
  agent_switched: "已切換 AI",
  host_lost: "與電腦的連線中斷",
  turn_failed: "這次回覆失敗",
  answer_rejected: "你的回覆未被接受",
} as const;

function Meta({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <p className={cx("mt-1 text-xs text-zinc-500", className)}>{children}</p>;
}

const FAILURES: Record<TurnFailure, (host: string) => string> = {
  agent_exited: () => "AI 在回覆前結束了",
  agent_unavailable: () => "這個 AI 目前無法使用",
  device_rejected: () => "這個裝置未獲准傳送訊息",
  signature_invalid: () => "訊息簽章無效，請重新傳送",
  prompt_expired: (host) => `${host} 沒有及時接收這則訊息`,
  host_lost: (host) => `與 ${host} 的連線中斷`,
};

function Prompt({ item }: { readonly item: PromptItem }) {
  const { hosts, items, resend } = useChat();
  const host = hosts.find((candidate) => candidate.id === item.agent.hostId)?.name ?? "你的電腦";
  const meta =
    item.state === "queued"
      ? !item.sending && isBehindAnotherTurn(items, item)
        ? "排隊中"
        : undefined
      : item.state === "cancelled"
        ? "已停止"
        : item.state === "failed"
          ? item.failure
            ? FAILURES[item.failure](host)
            : "傳送失敗"
          : undefined;
  return (
    <div className="flex flex-col items-end">
      <div className="max-w-[84%] rounded-xl bg-zinc-100 px-3 py-2 text-[13px] leading-[1.6] whitespace-pre-wrap text-zinc-900 wrap-anywhere">
        {item.text}
      </div>
      {meta ? (
        <Meta className={cx(item.state === "failed" && "text-red-600")}>
          {meta}
          {item.failure === "prompt_expired" ? (
            <button type="button" onClick={() => void resend(item.id)} className="ml-1 underline underline-offset-2">
              重新傳送
            </button>
          ) : null}
        </Meta>
      ) : null}
    </div>
  );
}

/** A queued prompt waits for an earlier turn of the thread, not just for its computer to pick it up. */
function isBehindAnotherTurn(items: readonly Item[], prompt: PromptItem) {
  return items
    .slice(0, items.indexOf(prompt))
    .some((earlier) => earlier.kind === "prompt" && (earlier.state === "queued" || earlier.state === "running"));
}

const MARKDOWN_PLUGINS = [remarkGfm];
const MARKDOWN_COMPONENTS: Components = {
  a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
};

function Reply({ text, streaming }: { readonly text: string; readonly streaming: boolean }) {
  const shown = useStreamingText(text, streaming);
  return (
    <div className="agent-md" data-streaming={streaming || shown !== text ? "" : undefined}>
      <Markdown remarkPlugins={MARKDOWN_PLUGINS} components={MARKDOWN_COMPONENTS}>
        {shown}
      </Markdown>
    </div>
  );
}

function Thought({ text }: { readonly text: string }) {
  const shown = useStreamingText(text, true);
  return <p className="line-clamp-2 text-xs text-zinc-500 italic wrap-anywhere">{shown.slice(-160)}</p>;
}

const TOOL_STATE: Record<ToolItem["status"], string> = {
  pending: "等待中",
  running: "執行中",
  done: "完成",
  failed: "失敗",
  cancelled: "已停止",
};

function ToolMark({ status }: { readonly status: ToolItem["status"] }) {
  switch (status) {
    case "pending":
    case "running":
      return <span className="agent-dot size-1.5 rounded-full bg-zinc-500" />;
    case "done":
      return <CheckIcon size={12} strokeWidth={2.2} />;
    case "failed":
      return <CloseIcon size={12} strokeWidth={2.2} className="text-red-600" />;
    case "cancelled":
      return <MinusIcon size={12} strokeWidth={2.2} />;
  }
}

function Tool({ item }: { readonly item: ToolItem }) {
  const active = item.status === "pending" || item.status === "running";
  return (
    <div
      data-line
      data-status={item.status}
      title={item.title}
      className={cx("flex min-w-0 items-center gap-2 text-xs", active ? "text-zinc-900" : "text-zinc-500")}
    >
      <span role="img" aria-label={TOOL_STATE[item.status]} className="grid w-3 shrink-0 place-items-center text-zinc-400">
        <ToolMark status={item.status} />
      </span>
      <span className="min-w-0 truncate">{item.title}</span>
    </div>
  );
}

function AskActions({ item }: { readonly item: AskItem }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {item.choices.map((choice) => {
        const allow = choice.effect.startsWith("allow");
        return item.form && allow ? (
          <button key={choice.id} type="submit" onClick={focusComposer} className={PRIMARY}>
            {choice.label}
          </button>
        ) : (
          <Chat.AskChoice key={choice.id} choice={choice} onClick={focusComposer} className={allow ? PRIMARY : SECONDARY}>
            {choice.label}
          </Chat.AskChoice>
        );
      })}
    </div>
  );
}

function AskCard({ item }: { readonly item: AskItem }) {
  const { items, hosts } = useChat();
  const prompt = items.find(
    (candidate): candidate is PromptItem => candidate.kind === "prompt" && candidate.turnId === item.turnId,
  );
  const host = hosts.find((candidate) => candidate.id === prompt?.agent.hostId)?.name ?? "你的電腦";
  if (item.answer.state !== "open") {
    const answer = item.answer;
    const chosen =
      answer.state === "answered"
        ? (item.choices.find((choice) => choice.id === answer.choice)?.label ?? "已回覆")
        : "已不需要回覆";
    return (
      <div data-line title={item.question} className="flex min-w-0 items-center gap-2 text-xs text-zinc-500">
        <span className="grid w-3 shrink-0 place-items-center text-zinc-400">
          <CheckIcon size={12} strokeWidth={2.2} />
        </span>
        <span className="min-w-0 truncate">
          {chosen}：{item.question}
        </span>
      </div>
    );
  }
  return (
    <Chat.Ask
      item={item}
      className="rounded-xl bg-white p-3.5 shadow-xs ring-1 ring-zinc-900/10 outline-none data-[state=open]:ring-amber-300"
    >
      <p title={item.question} className="line-clamp-4 text-sm leading-relaxed text-zinc-900 wrap-anywhere">
        {item.question}
      </p>
      {item.approval === "computer" ? <Meta>{`請在 ${host} 上核准`}</Meta> : null}
      {item.form ? (
        <Chat.AskForm className="mt-2 [&_fieldset]:flex [&_fieldset]:flex-col [&_fieldset]:gap-2 [&_input:not([type=checkbox])]:h-9 [&_input:not([type=checkbox])]:w-full [&_input:not([type=checkbox])]:rounded-md [&_input:not([type=checkbox])]:border [&_input:not([type=checkbox])]:border-zinc-300 [&_input:not([type=checkbox])]:px-2.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1 [&_label]:text-xs [&_label]:text-zinc-500">
          <AskActions item={item} />
        </Chat.AskForm>
      ) : (
        <AskActions item={item} />
      )}
    </Chat.Ask>
  );
}
