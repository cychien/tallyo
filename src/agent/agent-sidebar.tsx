import { isPromptTooLong } from "@parlor/chat";
import {
  type AgentConfirmation,
  Chat,
  type ChatState,
  useChat,
  useDevices,
  useLinkDevice,
} from "@parlor/client/react";
import { type ReactNode, useEffect, useState } from "react";

import { cx } from "../ui.js";
import { AgentPicker, OptionPicker, UsageMeter } from "./agent-options.js";
import { ChatItemView, PRIMARY, Working } from "./chat-items.js";
import { ComputerSummary, DisconnectPanel, OutsideHint } from "./computer.js";
import { ConfirmationCard } from "./confirmation-card.js";
import { DevicesPanel, LinkADevicePanel, LinkCard, LinkedNotices } from "./devices.js";
import { ArrowUpIcon, CloseIcon, ComputerIcon, MoreIcon, NewChatIcon, SparkIcon, Spinner, StopIcon } from "./icons.js";
import { ChoiceText, Menu, MenuItem, MenuLabel, MenuRadioItem, MenuSeparator } from "./menu.js";
import { CommandBlock } from "./panel.js";
import { sidebarView } from "./sidebar-view.js";
import { turnStage } from "./turn-stage.js";

type Task = "link" | "devices" | "disconnect";

export default function AgentSidebar({ titleId, onClose }: { readonly titleId: string; readonly onClose: () => void }) {
  const [task, setTask] = useState<Task | undefined>(undefined);
  return (
    <Chat.Root>
      <PublishThread />
      <div className="flex min-h-0 flex-1 flex-col">
        <Header titleId={titleId} onClose={onClose} onTask={setTask} />
        <Body task={task} onTaskDone={() => setTask(undefined)} />
      </div>
    </Chat.Root>
  );
}

function PublishThread() {
  const threadId = useChat().thread?.id;
  useEffect(() => {
    sidebarView.set({ threadId });
    return () => sidebarView.set({ threadId: undefined });
  }, [threadId]);
  return null;
}

const ICON_BUTTON =
  "grid size-8 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent aria-expanded:bg-zinc-100 aria-expanded:text-zinc-900";

function Header({
  titleId,
  onClose,
  onTask,
}: {
  readonly titleId: string;
  readonly onClose: () => void;
  readonly onTask: (task: Task) => void;
}) {
  const { status, thread, threads, agents, newThread } = useChat();
  const available = status !== "unavailable" && (agents.length > 0 || threads.length > 0);
  return (
    <header className="flex h-12 shrink-0 items-center gap-0.5 border-b border-zinc-200 pr-2 pl-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <SparkIcon size={17} className="shrink-0 text-zinc-700" />
        <h2 id={titleId} className="truncate text-sm font-semibold">
          {thread?.title ?? "AI 助理"}
        </h2>
      </div>
      {available ? (
        <button type="button" aria-label="新對話" title="新對話" onClick={newThread} disabled={thread === undefined} className={ICON_BUTTON}>
          <NewChatIcon size={16} />
        </button>
      ) : null}
      {available ? <MoreMenu onTask={onTask} /> : null}
      <button type="button" aria-label="關閉" title="關閉" onClick={onClose} className={ICON_BUTTON}>
        <CloseIcon size={17} />
      </button>
    </header>
  );
}

function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "剛剛";
  if (minutes < 60) return `${minutes} 分鐘前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小時前`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "昨天";
  if (days < 7) return `${days} 天前`;
  const date = new Date(at);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

/** Everything the header holds but a new conversation: earlier conversations, devices and the computer. */
function MoreMenu({ onTask }: { readonly onTask: (task: Task) => void }) {
  const { threads, thread, openThread, moreThreads, loadMoreThreads, loadingOlder, agent, link } = useChat();
  const linking = useLinkDevice();
  const devices = useDevices();
  const linked = link.status === "linked";
  return (
    <Menu
      label="更多"
      align="end"
      className="w-72"
      triggerClassName={ICON_BUTTON}
      trigger={<MoreIcon size={17} />}
    >
      {threads.length > 0 ? (
        <>
          <MenuLabel>對話紀錄</MenuLabel>
          {threads.map((choice) => (
            <MenuRadioItem key={choice.id} checked={choice.id === thread?.id} onSelect={() => openThread(choice.id)}>
              <ChoiceText name={choice.title} detail={relativeTime(choice.updatedAt)} />
            </MenuRadioItem>
          ))}
          {moreThreads ? (
            <MenuItem keepOpen disabled={loadingOlder} onSelect={() => void loadMoreThreads()}>
              <span className="flex items-center gap-2 text-zinc-500">
                {loadingOlder ? <Spinner size={14} /> : null}
                載入更早的對話
              </span>
            </MenuItem>
          ) : null}
        </>
      ) : null}
      {agent ? (
        <>
          {threads.length > 0 ? <MenuSeparator /> : null}
          <ComputerSummary />
          {linked && linking.available ? <MenuItem onSelect={() => onTask("link")}>連結其他裝置…</MenuItem> : null}
          {linked && devices.available ? <MenuItem onSelect={() => onTask("devices")}>已連結的裝置…</MenuItem> : null}
          <MenuItem onSelect={() => onTask("disconnect")}>
            <span className="text-red-600">中斷連線…</span>
          </MenuItem>
        </>
      ) : null}
    </Menu>
  );
}

function Body({ task, onTaskDone }: { readonly task: Task | undefined; readonly onTaskDone: () => void }) {
  const { status, unavailable, agents } = useChat();
  if (status === "loading") {
    return (
      <div className="flex flex-1 items-center justify-center text-zinc-400">
        <Spinner />
      </div>
    );
  }
  if (unavailable) return <Unavailable reason={unavailable.reason} />;
  if (status === "unavailable") {
    return (
      <Notice icon={<SparkIcon size={20} />} title="這裡無法使用 AI 助理">
        <p>伺服器沒有啟用登入，AI 助理需要登入後才能使用。</p>
      </Notice>
    );
  }
  return (
    <>
      <LinkedNotices />
      {task === "link" ? <LinkADevicePanel onClose={onTaskDone} /> : null}
      {task === "devices" ? <DevicesPanel onClose={onTaskDone} /> : null}
      {task === "disconnect" ? <DisconnectPanel onClose={onTaskDone} /> : null}
      <Chat.Confirmations className="flex flex-col gap-2 px-3 empty:hidden [&:not(:empty)]:pt-3">
        {(confirmation: AgentConfirmation) =>
          confirmation.threadId === undefined ? <ConfirmationCard confirmation={confirmation} /> : null
        }
      </Chat.Confirmations>
      {agents.length === 0 ? <ConnectComputer /> : <Conversation />}
    </>
  );
}

function Notice({ icon, title, busy = false, children }: { readonly icon: ReactNode; readonly title: string; readonly busy?: boolean; readonly children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 py-10 text-center">
      <div className="mb-4 grid size-11 place-items-center rounded-full bg-zinc-100 text-zinc-500">{busy ? <Spinner size={20} /> : icon}</div>
      <p className="text-sm font-semibold text-zinc-900">{title}</p>
      <div className="mt-1.5 flex w-full flex-col items-center gap-3 text-[13px] leading-relaxed text-pretty text-zinc-500">{children}</div>
    </div>
  );
}

const UNAVAILABLE: Record<NonNullable<ChatState["unavailable"]>["reason"], { title: string; body: string }> = {
  forbidden: { title: "你的帳號不能使用 AI 助理", body: "Tallyo 沒有讓這個帳號使用 AI 助理。" },
  not_found: { title: "這裡沒有啟用 AI 助理", body: "伺服器沒有安裝 AI 助理的對話服務。" },
  unauthenticated: { title: "請重新登入", body: "登入狀態已失效，重新登入後就能使用 AI 助理。" },
  error: { title: "暫時連不上 AI 助理", body: "正在自動重試，請稍候。" },
};

function Unavailable({ reason }: { readonly reason: NonNullable<ChatState["unavailable"]>["reason"] }) {
  const copy = UNAVAILABLE[reason];
  return (
    <Notice icon={<SparkIcon size={20} />} title={copy.title} busy={reason === "error"}>
      <p>{copy.body}</p>
    </Notice>
  );
}

function ConnectComputer() {
  const { hosts, connect } = useChat();
  if (hosts.length > 0) {
    return (
      <Notice icon={<ComputerIcon size={20} />} title="電腦上沒有可用的 AI">
        <p>
          已連接 {hosts.map((host) => host.name).join("、")}，但上面沒有可用的 Claude Code 或 Codex。請在電腦上安裝並登入其中一個，或確認電腦已開機連線。
        </p>
      </Notice>
    );
  }
  return (
    <Notice icon={<ComputerIcon size={20} />} title="連接你的電腦">
      {connect.kind === "here" ? (
        <ConnectHere start={connect.start} />
      ) : (
        <>
          <p>AI 助理用的是你電腦上的 Claude Code 或 Codex。在電腦的終端機執行一次這個指令：</p>
          <CommandBlock command={connect.command} />
        </>
      )}
    </Notice>
  );
}

function ConnectHere({ start }: { readonly start: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        setPending(true);
        void start().finally(() => setPending(false));
      }}
      className={PRIMARY}
    >
      {pending ? <Spinner size={14} /> : <ComputerIcon size={14} />}
      使用這台電腦上的 AI
    </button>
  );
}

function Conversation() {
  const { items, status, hosts, agents } = useChat();
  const working = status === "sending" || status === "running";
  const last = items.at(-1)?.id;
  const stage = working
    ? turnStage(items, {
        hostName: (hostId) => hosts.find((host) => host.id === hostId)?.name,
        agentName: (hostId, agentId) => agents.find((agent) => agent.key === `${hostId}/${agentId}`)?.name,
      })
    : undefined;
  const since = useTurnStart(stage?.turnId);
  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        <Chat.Thread
          aria-label="對話"
          className="relative flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto px-4 py-4 empty:hidden [&>li]:min-w-0 [&>li:empty]:hidden [&>li:has(>[data-line])+li:empty+li:has(>[data-line])]:-mt-1.5 [&>li:has(>[data-line])+li:has(>[data-line])]:-mt-1.5 [&>li:not([data-kind=prompt])+li[data-kind=prompt]]:mt-2.5 [&>li[data-kind=prompt]+li:not([data-kind=prompt])]:mt-2.5"
          empty={<ThreadEmpty />}
          older={
            <div className="flex justify-center">
              <Chat.LoadOlder className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100">顯示更早的訊息</Chat.LoadOlder>
            </div>
          }
        >
          {(item) => {
            const latest = working && item.id === last;
            return (
              <>
                <ChatItemView item={item} latest={latest} />
                {latest ? (
                  <div className="mt-2">
                    <Working label={stage?.label ?? "處理中"} since={since} />
                  </div>
                ) : null}
              </>
            );
          }}
        </Chat.Thread>
      </div>
      <LinkCard />
      <Composer />
    </>
  );
}

/** When this tab first saw the turn running, so its elapsed time survives the indicator moving down the thread. */
function useTurnStart(turnId: string | undefined): number {
  const [start, setStart] = useState(() => ({ turnId, at: Date.now() }));
  if (start.turnId !== turnId) {
    const next = { turnId, at: Date.now() };
    setStart(next);
    return next.at;
  }
  return start.at;
}

const SUGGESTIONS = ["比較這週和上週的訪客", "哪個管道帶來最多營收？", "最近 30 天最熱門的頁面是哪些？"];

function ThreadEmpty() {
  const { setDraft, send, link, agent } = useChat();
  const ready = link.status === "linked" && agent?.ready === true;
  const ask = (suggestion: string) => {
    if (!ready) return setDraft(suggestion);
    send(suggestion).catch(() => setDraft(suggestion));
  };
  return (
    <div className="flex flex-1 flex-col justify-end px-4 pb-4">
      <p className="text-[15px] font-semibold text-zinc-900">需要幫忙嗎？</p>
      <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
        AI 助理看得到你目前的頁面，可以幫你查數據、建立目標或報表。
        <OutsideHint />
      </p>
      <div className="mt-4 flex flex-col items-start gap-1.5">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => ask(suggestion)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-left text-[13px] text-zinc-800 transition-colors hover:bg-zinc-50"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </div>
  );
}

function statusText({ wait, setup, link, presenceDue }: ChatState): string {
  if (setup?.step === "passkey") return "等待通行金鑰…";
  if (link.status === "unlinked") return "連結這個裝置後才能傳送訊息";
  if (wait) return wait.reason === "offline" ? `等待 ${wait.hostName} 上線` : `等待 ${wait.hostName} 核准這個裝置`;
  if (presenceDue) return "傳送時會要求 Face ID 或 Touch ID";
  return "";
}

const ROUND = "grid size-8 shrink-0 place-items-center rounded-full disabled:cursor-not-allowed disabled:opacity-40";

function Composer() {
  const chat = useChat();
  const problem = isPromptTooLong(chat.draft) ? "訊息太長了，請縮短後再傳送" : chat.error;
  const status = statusText(chat);
  return (
    <div className="shrink-0 px-3 pt-1 pb-3">
      {problem ? (
        <p role="alert" className="mb-2 px-1 text-xs text-red-600">
          {problem}
        </p>
      ) : null}
      <Chat.Composer className="rounded-xl border border-zinc-300 bg-white shadow-xs transition-[box-shadow,border-color] focus-within:border-zinc-500 focus-within:ring-3 focus-within:ring-zinc-200">
        <Chat.Input
          name="message"
          aria-label="訊息"
          placeholder="請 AI 助理幫你…"
          rows={2}
          className="block field-sizing-content max-h-48 min-h-14 w-full resize-none bg-transparent px-3 pt-2.5 text-sm outline-none placeholder:text-zinc-400 disabled:cursor-not-allowed"
        />
        <div className="flex items-center gap-1 px-1.5 pb-2">
          <AgentPicker />
          <OptionPicker />
          <Chat.Status className="flex min-w-0 flex-1 items-center justify-end gap-1.5 pr-2 text-xs text-zinc-500">
            <span className="truncate">{status}</span>
          </Chat.Status>
          <UsageMeter />
          <Chat.Stop aria-label="停止" title="停止" className={cx(ROUND, "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50")}>
            <StopIcon size={14} />
          </Chat.Stop>
          {chat.status !== "running" && chat.status !== "waiting" ? (
            <Chat.Send aria-label="傳送" title="傳送" className={cx(ROUND, "bg-zinc-900 text-white enabled:hover:bg-zinc-800")}>
              {chat.status === "sending" ? <Spinner size={16} /> : <ArrowUpIcon size={16} strokeWidth={2.2} />}
            </Chat.Send>
          ) : null}
        </div>
      </Chat.Composer>
    </div>
  );
}
