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
import { messages } from "../i18n/index.js";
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

const m = messages({
  "zh-TW": {
    ask: "問 Tallyo",
    newThread: "新對話",
    close: "關閉",
    justNow: "剛剛",
    minutesAgo: "{n} 分鐘前",
    hoursAgo: "{n} 小時前",
    yesterday: "昨天",
    daysAgo: "{n} 天前",
    more: "更多",
    history: "對話紀錄",
    loadOlder: "載入更早的對話",
    linkDevice: "連結其他裝置…",
    devices: "已連結的裝置…",
    disconnect: "中斷連線…",
    noSignInTitle: "這裡還不能問 Tallyo",
    noSignInBody: "伺服器沒有啟用登入，登入後才能問 Tallyo。",
    forbiddenTitle: "你的帳號不能問 Tallyo",
    forbiddenBody: "這個帳號沒有使用問 Tallyo 的權限。",
    notFoundTitle: "這裡沒有啟用問 Tallyo",
    notFoundBody: "伺服器沒有安裝問 Tallyo 的對話服務。",
    signedOutTitle: "請重新登入",
    signedOutBody: "登入狀態已失效，重新登入後就能問 Tallyo。",
    errorTitle: "暫時連不上 Tallyo",
    errorBody: "正在自動重試，請稍候。",
    noAgentTitle: "電腦上沒有可用的 AI",
    noAgentBody: "已連接 {hosts}，但上面沒有可用的 Claude Code 或 Codex。請在電腦上安裝並登入其中一個，或確認電腦已開機連線。",
    hostSeparator: "、",
    connectTitle: "連接你的電腦",
    connectBody: "Tallyo 使用你電腦本機的 local agent (Claude Code / Codex)。在終端機輸入以下指令以連接：",
    conversation: "對話",
    showOlder: "顯示更早的訊息",
    suggestion1: "比較這週和上週的訪客",
    suggestion2: "哪個渠道帶來最多營收？",
    suggestion3: "最近 30 天最熱門的頁面是哪些？",
    emptyTitle: "需要幫忙嗎？",
    emptyBody: "Tallyo 看得到你目前的頁面，可以幫你查數據、建立目標或報表。",
    waitingPasskey: "等待通行金鑰…",
    unlinked: "連結這個裝置後才能傳送訊息",
    waitingOnline: "等待 {host} 上線",
    waitingApproval: "等待 {host} 核准這個裝置",
    presence: "傳送時會要求 Face ID 或 Touch ID",
    tooLong: "訊息太長了，請縮短後再傳送",
    message: "訊息",
    placeholder: "請 Tallyo 幫你…",
    stop: "停止",
    send: "傳送",
  },
  "zh-CN": {
    ask: "问 Tallyo",
    newThread: "新对话",
    close: "关闭",
    justNow: "刚刚",
    minutesAgo: "{n} 分钟前",
    hoursAgo: "{n} 小时前",
    yesterday: "昨天",
    daysAgo: "{n} 天前",
    more: "更多",
    history: "对话记录",
    loadOlder: "加载更早的对话",
    linkDevice: "关联其他设备…",
    devices: "已关联的设备…",
    disconnect: "断开连接…",
    noSignInTitle: "这里还不能问 Tallyo",
    noSignInBody: "服务器未启用登录，登录后才能问 Tallyo。",
    forbiddenTitle: "你的账号不能问 Tallyo",
    forbiddenBody: "这个账号没有使用问 Tallyo 的权限。",
    notFoundTitle: "这里没有启用问 Tallyo",
    notFoundBody: "服务器没有安装问 Tallyo 的对话服务。",
    signedOutTitle: "请重新登录",
    signedOutBody: "登录状态已失效，重新登录后就能问 Tallyo。",
    errorTitle: "暂时连不上 Tallyo",
    errorBody: "正在自动重试，请稍候。",
    noAgentTitle: "电脑上没有可用的 AI",
    noAgentBody: "已连接 {hosts}，但上面没有可用的 Claude Code 或 Codex。请在电脑上安装并登录其中一个，或确认电脑已开机并联网。",
    hostSeparator: "、",
    connectTitle: "连接你的电脑",
    connectBody: "Tallyo 使用你电脑本地的 local agent（Claude Code / Codex）。在终端中输入以下命令即可连接：",
    conversation: "对话",
    showOlder: "显示更早的消息",
    suggestion1: "对比这周和上周的访客",
    suggestion2: "哪个渠道带来的收入最多？",
    suggestion3: "最近 30 天最热门的页面有哪些？",
    emptyTitle: "需要帮忙吗？",
    emptyBody: "Tallyo 能看到你当前的页面，可以帮你查数据、创建目标或报表。",
    waitingPasskey: "等待通行密钥…",
    unlinked: "关联这台设备后才能发送消息",
    waitingOnline: "等待 {host} 上线",
    waitingApproval: "等待 {host} 批准这台设备",
    presence: "发送时会要求 Face ID 或 Touch ID",
    tooLong: "消息太长了，请缩短后再发送",
    message: "消息",
    placeholder: "请 Tallyo 帮你…",
    stop: "停止",
    send: "发送",
  },
  en: {
    ask: "Ask Tallyo",
    newThread: "New conversation",
    close: "Close",
    justNow: "Just now",
    minutesAgo: "{n}m ago",
    hoursAgo: "{n}h ago",
    yesterday: "Yesterday",
    daysAgo: "{n}d ago",
    more: "More",
    history: "Conversations",
    loadOlder: "Load earlier conversations",
    linkDevice: "Link another device…",
    devices: "Linked devices…",
    disconnect: "Disconnect…",
    noSignInTitle: "Ask Tallyo isn't available here",
    noSignInBody: "The server doesn't have sign-in enabled; Ask Tallyo needs you to be signed in.",
    forbiddenTitle: "Your account can't use Ask Tallyo",
    forbiddenBody: "This account doesn't have permission to use Ask Tallyo.",
    notFoundTitle: "Ask Tallyo isn't enabled here",
    notFoundBody: "The server doesn't have Ask Tallyo's chat service installed.",
    signedOutTitle: "Please sign in again",
    signedOutBody: "Your session has expired. Sign in again to use Ask Tallyo.",
    errorTitle: "Can't reach Tallyo right now",
    errorBody: "Retrying automatically. Hang tight.",
    noAgentTitle: "No AI available on your computer",
    noAgentBody: "Connected to {hosts}, but there's no Claude Code or Codex available on it. Install and sign in to one of them, or make sure the computer is on and online.",
    hostSeparator: ", ",
    connectTitle: "Connect your computer",
    connectBody: "Tallyo uses the local agent on your computer (Claude Code / Codex). Run this command in a terminal to connect:",
    conversation: "Conversation",
    showOlder: "Show earlier messages",
    suggestion1: "Compare visitors this week with last week",
    suggestion2: "Which channel brings in the most revenue?",
    suggestion3: "What were the top pages in the last 30 days?",
    emptyTitle: "Need a hand?",
    emptyBody: "Tallyo can see the page you're on, and can look up numbers or create goals and reports for you.",
    waitingPasskey: "Waiting for passkey…",
    unlinked: "Link this device to send messages",
    waitingOnline: "Waiting for {host} to come online",
    waitingApproval: "Waiting for {host} to approve this device",
    presence: "Sending will ask for Face ID or Touch ID",
    tooLong: "The message is too long. Shorten it and send again",
    message: "Message",
    placeholder: "Ask Tallyo to…",
    stop: "Stop",
    send: "Send",
  },
});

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
          {thread?.title ?? m("ask")}
        </h2>
      </div>
      {available ? (
        <button type="button" aria-label={m("newThread")} title={m("newThread")} onClick={newThread} disabled={thread === undefined} className={ICON_BUTTON}>
          <Icon icon={BubbleChatAddIcon} size={17} />
        </button>
      ) : null}
      {available ? <MoreMenu onTask={onTask} /> : null}
      <button type="button" aria-label={m("close")} title={m("close")} onClick={onClose} className={ICON_BUTTON}>
        <CloseIcon size={17} />
      </button>
    </header>
  );
}

function relativeTime(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return m("justNow");
  if (minutes < 60) return m("minutesAgo", { n: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return m("hoursAgo", { n: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return m("yesterday");
  if (days < 7) return m("daysAgo", { n: days });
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
      label={m("more")}
      align="end"
      className="w-72"
      triggerClassName={ICON_BUTTON}
      trigger={<Icon icon={HistoryIcon} size={17} />}
    >
      {threads.length > 0 ? (
        <>
          <MenuLabel>{m("history")}</MenuLabel>
          {threads.map((choice) => (
            <MenuRadioItem key={choice.id} checked={choice.id === thread?.id} onSelect={() => openThread(choice.id)}>
              <ChoiceText name={choice.title} detail={relativeTime(choice.updatedAt)} />
            </MenuRadioItem>
          ))}
          {moreThreads ? (
            <MenuItem keepOpen disabled={loadingOlder} onSelect={() => void loadMoreThreads()}>
              <span className="flex items-center gap-2 text-mute-2">
                {loadingOlder ? <Spinner size={14} /> : null}
                {m("loadOlder")}
              </span>
            </MenuItem>
          ) : null}
        </>
      ) : null}
      {agent ? (
        <>
          {threads.length > 0 ? <MenuSeparator /> : null}
          <ComputerSummary />
          {linked && linking.available ? <MenuItem onSelect={() => onTask("link")}>{m("linkDevice")}</MenuItem> : null}
          {linked && devices.available ? <MenuItem onSelect={() => onTask("devices")}>{m("devices")}</MenuItem> : null}
          <MenuItem onSelect={() => onTask("disconnect")}>
            <span className="text-danger">{m("disconnect")}</span>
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
      <Notice icon={<SparkIcon size={20} />} title={m("noSignInTitle")}>
        <p>{m("noSignInBody")}</p>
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
  forbidden: { title: m("forbiddenTitle"), body: m("forbiddenBody") },
  not_found: { title: m("notFoundTitle"), body: m("notFoundBody") },
  unauthenticated: { title: m("signedOutTitle"), body: m("signedOutBody") },
  error: { title: m("errorTitle"), body: m("errorBody") },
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
      <Notice icon={<ComputerIcon size={20} />} title={m("noAgentTitle")}>
        <p>
          {m("noAgentBody", { hosts: hosts.map((host) => host.name).join(m("hostSeparator")) })}
        </p>
      </Notice>
    );
  }
  return (
    <Notice icon={<ComputerIcon size={20} />} title={m("connectTitle")}>
      {connect.kind === "here" ? (
        <ConnectHere start={connect.start} />
      ) : (
        <>
          <p>{m("connectBody")}</p>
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
          aria-label={m("conversation")}
          className="relative flex min-h-0 flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto px-4 py-4 empty:hidden [&>li]:min-w-0 [&>li:empty]:hidden [&>li:has(>[data-line])+li:empty+li:has(>[data-line])]:-mt-1.5 [&>li:has(>[data-line])+li:has(>[data-line])]:-mt-1.5 [&>li:not([data-kind=prompt])+li[data-kind=prompt]]:mt-2.5 [&>li[data-kind=prompt]+li:not([data-kind=prompt])]:mt-2.5"
          empty={<ThreadEmpty />}
          older={
            <div className="flex justify-center">
              <Chat.LoadOlder className="rounded-md px-2 py-1 text-12 text-mute-2 hover:bg-well">{m("showOlder")}</Chat.LoadOlder>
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

const SUGGESTIONS = [m("suggestion1"), m("suggestion2"), m("suggestion3")];

function ThreadEmpty() {
  const { setDraft, send, link, agent } = useChat();
  const ready = link.status === "linked" && agent?.ready === true;
  const ask = (suggestion: string) => {
    if (!ready) return setDraft(suggestion);
    send(suggestion).catch(() => setDraft(suggestion));
  };
  return (
    <div className="flex flex-1 flex-col justify-end px-4 pb-4">
      <p className="text-15 font-medium text-ink">{m("emptyTitle")}</p>
      <p className="mt-1.5 text-12 leading-relaxed text-mute-2">
        {m("emptyBody")}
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
  if (setup?.step === "passkey") return m("waitingPasskey");
  if (link.status === "unlinked") return m("unlinked");
  if (wait) return wait.reason === "offline" ? m("waitingOnline", { host: wait.hostName }) : m("waitingApproval", { host: wait.hostName });
  if (presenceDue) return m("presence");
  return "";
}

const ROUND = "grid size-7 shrink-0 place-items-center rounded-[8px] disabled:cursor-not-allowed disabled:opacity-40";

function Composer() {
  const chat = useChat();
  const problem = isPromptTooLong(chat.draft) ? m("tooLong") : chat.error;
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
          aria-label={m("message")}
          placeholder={m("placeholder")}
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
          <Chat.Stop aria-label={m("stop")} title={m("stop")} className={cx(ROUND, "bg-white text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-3)] hover:bg-sunk")}>
            <StopIcon size={18} />
          </Chat.Stop>
          <Chat.Send aria-label={m("send")} title={m("send")} className={cx(ROUND, "bg-ink text-white enabled:hover:bg-ink-2")}>
            {chat.status === "sending" ? <Spinner size={16} /> : <ArrowUpIcon size={16} strokeWidth={2.2} />}
          </Chat.Send>
        </div>
      </Chat.Composer>
    </div>
  );
}
