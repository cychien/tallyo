import { isPromptTooLong } from "@parlor/chat";
import {
  type AgentConfirmation,
  Chat,
  type ChatState,
  useChat,
  useDevices,
  useLinkDevice,
} from "@parlor/client/react";
import { BubbleChatAddIcon, HistoryIcon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect, useState } from "react";

import { Icon } from "../components/icon.js";
import { cx } from "../lib/cx.js";
import { AgentPicker, OptionPicker, UsageMeter } from "./agent-options.js";
import { AskTallyoMark } from "./ask-mark.js";
import { ChatItemView, Working } from "./chat-items.js";
import { ComputerSummary, ConnectHere, DisconnectPanel, HostOfflineCard, OutsideHint } from "./computer.js";
import { ConfirmationCard } from "./confirmation-card.js";
import { DevicesPanel, LinkADevicePanel, LinkCard, LinkedNotices } from "./devices.js";
import { ArrowUpIcon, CloseIcon, ComputerIcon, SparkIcon, Spinner, StopIcon } from "./icons.js";
import { ChoiceText, Menu, MenuItem, MenuLabel, MenuRadioItem, MenuSeparator } from "./menu.js";
import { CommandBlock } from "./panel.js";
import { sidebarView } from "./sidebar-view.js";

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
  "grid size-8 shrink-0 place-items-center rounded-md text-mute-2 hover:bg-well hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent aria-expanded:bg-well aria-expanded:text-ink";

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
    <header className="flex h-[52px] shrink-0 items-center gap-0.5 border-b border-sidebar-edge pr-2 pl-4">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <AskTallyoMark />
        <h2 id={titleId} className="truncate text-14 font-medium">
          {thread?.title ?? "問 Tallyo"}
        </h2>
      </div>
      {available ? (
        <button type="button" aria-label="新對話" title="新對話" onClick={newThread} disabled={thread === undefined} className={ICON_BUTTON}>
          <Icon icon={BubbleChatAddIcon} size={17} />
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
      trigger={<Icon icon={HistoryIcon} size={17} />}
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
              <span className="flex items-center gap-2 text-mute-2">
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
            <span className="text-danger">中斷連線…</span>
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
      <div className="flex flex-1 items-center justify-center text-faint">
        <Spinner />
      </div>
    );
  }
  if (unavailable) return <Unavailable reason={unavailable.reason} />;
  if (status === "unavailable") {
    return (
      <Notice icon={<SparkIcon size={20} />} title="這裡還不能問 Tallyo">
        <p>伺服器沒有啟用登入，登入後才能問 Tallyo。</p>
      </Notice>
    );
  }
  return (
    <>
      <LinkedNotices />
      {task === "link" ? <LinkADevicePanel onClose={onTaskDone} /> : null}
      {task === "devices" ? <DevicesPanel onClose={onTaskDone} /> : null}
      {task === "disconnect" ? <DisconnectPanel onClose={onTaskDone} /> : null}
      <Chat.Confirmations className="relative z-2 flex flex-col gap-2 px-3 empty:hidden [&:not(:empty)]:pt-3">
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
      <div className="mb-4 grid size-11 place-items-center rounded-full bg-well text-mute-2">{busy ? <Spinner size={20} /> : icon}</div>
      <p className="text-14 font-medium text-ink">{title}</p>
      <div className="mt-1.5 flex w-full flex-col items-center gap-3 text-13 leading-relaxed text-pretty text-mute-2">{children}</div>
    </div>
  );
}

const UNAVAILABLE: Record<NonNullable<ChatState["unavailable"]>["reason"], { title: string; body: string }> = {
  forbidden: { title: "你的帳號不能問 Tallyo", body: "這個帳號沒有使用問 Tallyo 的權限。" },
  not_found: { title: "這裡沒有啟用問 Tallyo", body: "伺服器沒有安裝問 Tallyo 的對話服務。" },
  unauthenticated: { title: "請重新登入", body: "登入狀態已失效，重新登入後就能問 Tallyo。" },
  error: { title: "暫時連不上 Tallyo", body: "正在自動重試，請稍候。" },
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
          <p>Tallyo 使用你電腦本機的 local agent (Claude Code / Codex)。在終端機輸入以下指令以連接：</p>
          <CommandBlock command={connect.command} />
        </>
      )}
    </Notice>
  );
}

/** Which edges of a scroller still have content past them, kept current as it scrolls, resizes or grows. */
function useScrollFades() {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const [more, setMore] = useState({ above: false, below: false });
  useEffect(() => {
    if (!scroller) return;
    const paint = () => {
      const slack = scroller.scrollHeight - scroller.clientHeight;
      const above = scroller.scrollTop > 1;
      const below = scroller.scrollTop < slack - 1;
      setMore((current) => (current.above === above && current.below === below ? current : { above, below }));
    };
    paint();
    scroller.addEventListener("scroll", paint, { passive: true });
    const resized = new ResizeObserver(paint);
    resized.observe(scroller);
    const changed = new MutationObserver(paint);
    changed.observe(scroller, { childList: true, subtree: true, characterData: true });
    return () => {
      scroller.removeEventListener("scroll", paint);
      resized.disconnect();
      changed.disconnect();
    };
  }, [scroller]);
  return { ref: setScroller, more };
}

function Conversation() {
  const { items, status } = useChat();
  const working = status === "sending" || status === "running";
  const last = items.at(-1)?.id;
  const fades = useScrollFades();
  return (
    <>
      <div
        className="agent-fade flex min-h-0 flex-1 flex-col"
        data-more-above={fades.more.above ? "" : undefined}
        data-more-below={fades.more.below ? "" : undefined}
      >
        <Chat.Thread
          ref={fades.ref}
          aria-label="對話"
          className="relative flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto px-4 py-4 empty:hidden [&>li]:min-w-0 [&>li:empty]:hidden [&>li:has(>[data-line])+li:empty+li:has(>[data-line])]:-mt-1.5 [&>li:has(>[data-line])+li:has(>[data-line])]:-mt-1.5 [&>li:not([data-kind=prompt])+li[data-kind=prompt]]:mt-2.5 [&>li[data-kind=prompt]+li:not([data-kind=prompt])]:mt-2.5"
          empty={<ThreadEmpty />}
          older={
            <div className="flex justify-center">
              <Chat.LoadOlder className="rounded-md px-2 py-1 text-12 text-mute-2 hover:bg-well">顯示更早的訊息</Chat.LoadOlder>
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
                    <Working />
                  </div>
                ) : null}
              </>
            );
          }}
        </Chat.Thread>
      </div>
      <HostOfflineCard />
      <LinkCard />
      <Composer />
    </>
  );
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
      <p className="text-15 font-medium text-ink">需要幫忙嗎？</p>
      <p className="mt-1.5 text-12 leading-relaxed text-mute-2">
        Tallyo 看得到你目前的頁面，可以幫你查數據、建立目標或報表。
        <OutsideHint />
      </p>
      <div className="mt-4 flex flex-col items-start gap-1.5">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            onClick={() => ask(suggestion)}
            className="rounded-lg border border-line bg-white px-3 py-1.5 text-left text-13 text-ink transition-colors hover:bg-sunk"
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

const ROUND = "grid size-7 shrink-0 place-items-center rounded-[8px] disabled:cursor-not-allowed disabled:opacity-40";

function Composer() {
  const chat = useChat();
  const problem = isPromptTooLong(chat.draft) ? "訊息太長了，請縮短後再傳送" : chat.error;
  const status = statusText(chat);
  return (
    <div className="shrink-0 px-3 pt-1 pb-3">
      {problem ? (
        <p role="alert" className="mb-2 px-1 text-12 text-danger">
          {problem}
        </p>
      ) : null}
      <Chat.Composer className="rounded-2xl border border-line-3 bg-white shadow-xs transition-[box-shadow,border-color] focus-within:border-brand focus-within:ring-3 focus-within:ring-mist">
        <Chat.Input
          name="message"
          aria-label="訊息"
          placeholder="請 Tallyo 幫你…"
          rows={2}
          className="block field-sizing-content max-h-48 min-h-16 w-full resize-none bg-transparent px-3.5 pt-3 text-13 leading-[20px] outline-none placeholder:text-faint disabled:cursor-not-allowed"
        />
        <div className="flex items-center gap-1.5 pr-2 pb-2 pl-2.5">
          <AgentPicker />
          <OptionPicker />
          <Chat.Status className="flex min-w-0 flex-1 items-center justify-end gap-1.5 pr-2 text-12 text-mute-2">
            <span className="truncate">{status}</span>
          </Chat.Status>
          <UsageMeter />
          <Chat.Stop aria-label="停止" title="停止" className={cx(ROUND, "bg-white text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-3)] hover:bg-sunk")}>
            <StopIcon size={18} />
          </Chat.Stop>
          <Chat.Send aria-label="傳送" title="傳送" className={cx(ROUND, "bg-ink text-white enabled:hover:bg-ink-2")}>
            {chat.status === "sending" ? <Spinner size={16} /> : <ArrowUpIcon size={16} strokeWidth={2.2} />}
          </Chat.Send>
        </div>
      </Chat.Composer>
    </div>
  );
}
