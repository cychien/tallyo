import { Alert02Icon, ArrowDataTransferHorizontalIcon, CheckIcon, ClaudeIcon } from "@hugeicons/core-free-icons";
import { type ComputerConnection, parseComputerConnection } from "@parlor/auth/client";
import { useSession } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import codexLogo from "../assets/brand/codex.svg";
import { auth } from "../auth/client.js";
import { Mark } from "../components/brand.js";
import { Icon } from "../components/icon.js";
import { SplitLayout } from "../components/split-layout.js";
import { Step } from "../components/step.js";
import { Button, ButtonLink } from "../components/ui/button.js";
import { CheckboxField } from "../components/ui/choice.js";
import { messages } from "../i18n/index.js";
import { cx } from "../lib/cx.js";

const m = messages({
  "zh-TW": {
    section: "連接電腦",
    incomplete: "這個連結不完整",
    rerun: "請在你的電腦上重新執行 connect 指令。",
    yourAccount: "你的帳號",
    title: "連接 {host}？",
    cancel: "取消",
    connecting: "連接中…",
    connect: "連接",
    body: "連接後，{account} 在問 Tallyo 的提問，會交給這台電腦上的 Claude Code 或 Codex 處理。請確認是你剛執行 connect 的電腦。",
    agentTools: "也讓這台電腦上的 Claude Code 和 Codex，在你提到 {tallyo} 時使用它",
    connected: "電腦已連接",
    open: "前往 Tallyo",
    ready: "你電腦上的 Claude Code 或 Codex 已經可以在問 Tallyo 裡使用。",
    askThere: "在那台電腦的 Claude Code 或 Codex 裡，也可以請它「用 {tools} 幫我…」。",
  },
  "zh-CN": {
    section: "连接电脑",
    incomplete: "这个链接不完整",
    rerun: "请在你的电脑上重新运行 connect 命令。",
    yourAccount: "你的账号",
    title: "连接 {host}？",
    cancel: "取消",
    connecting: "连接中…",
    connect: "连接",
    body: "连接后，{account} 在问 Tallyo 中的提问会交给这台电脑上的 Claude Code 或 Codex 处理。请确认这是你刚刚运行 connect 的电脑。",
    agentTools: "同时允许这台电脑上的 Claude Code 和 Codex 在你提到 {tallyo} 时使用它",
    connected: "电脑已连接",
    open: "前往 Tallyo",
    ready: "你电脑上的 Claude Code 或 Codex 现在可以在问 Tallyo 中使用了。",
    askThere: "在那台电脑的 Claude Code 或 Codex 中，也可以让它“用 {tools} 帮我…”。",
  },
  en: {
    section: "Connect a computer",
    incomplete: "This link is incomplete",
    rerun: "Run the connect command on your computer again.",
    yourAccount: "your account",
    title: "Connect {host}?",
    cancel: "Cancel",
    connecting: "Connecting…",
    connect: "Connect",
    body: "Once connected, questions {account} asks in Ask Tallyo are handled by Claude Code or Codex on this computer. Make sure it's the computer where you just ran connect.",
    agentTools: "Also let Claude Code and Codex on this computer use it when you mention {tallyo}",
    connected: "Computer connected",
    open: "Go to Tallyo",
    ready: "Claude Code or Codex on your computer is now available in Ask Tallyo.",
    askThere: "In Claude Code or Codex on that computer, you can also ask it to “use {tools} to…”.",
  },
});

export const Route = createFileRoute("/connect-computer")({
  staticData: {
    description:
      "Approve a computer that ran `npx @parlor/agent-host connect`, so its Claude Code or Codex answers in 問 Tallyo; then says it is connected.",
  },
  component: ConnectComputer,
});

const LOGO_TILE = "grid size-12 place-items-center rounded-[13px] border border-line bg-white shadow-xs";

/** Tallyo on one side, the coding agents it connects to on the other; once connected, a green check joins them. */
function ConnectionLogos({ connected = false }: { readonly connected?: boolean }) {
  return (
    <div aria-hidden="true" className="flex items-center gap-3">
      <span className={LOGO_TILE}>
        <Mark className="size-8" />
      </span>
      {connected ? (
        <span className="flex items-center">
          <span className="h-0.5 w-2.5 rounded-full bg-brand/40" />
          <span className="mx-1 grid size-6 place-items-center rounded-full bg-brand text-white shadow-xs">
            <Icon icon={CheckIcon} size={14} strokeWidth={2.6} />
          </span>
          <span className="h-0.5 w-2.5 rounded-full bg-brand/40" />
        </span>
      ) : (
        <Icon icon={ArrowDataTransferHorizontalIcon} size={20} className="text-faint" />
      )}
      <span className="flex">
        <span className={LOGO_TILE}>
          <Icon icon={ClaudeIcon} size={30} className="text-[#d97757]" />
        </span>
        <span className={cx(LOGO_TILE, "-ml-3.5 ring-2 ring-paper")}>
          <img src={codexLogo} alt="" className="size-[34px]" />
        </span>
      </span>
    </div>
  );
}

function ConnectComputer() {
  const [connection] = useState<ComputerConnection | undefined>(() => parseComputerConnection(window.location.search));
  return (
    <SplitLayout>
      <section aria-label={m("section")}>
        {!connection ? (
          <Step icon={Alert02Icon} tone="danger" title={m("incomplete")}>
            {m("rerun")}
          </Step>
        ) : connection.step === "connected" ? (
          <Connected agentTools={connection.agentTools} />
        ) : (
          <Confirm request={connection.request} />
        )}
      </section>
    </SplitLayout>
  );
}

function Confirm({ request }: { readonly request: Extract<ComputerConnection, { step: "confirm" }>["request"] }) {
  const session = useSession();
  const [agentTools, setAgentTools] = useState(true);
  const [answering, setAnswering] = useState<"connect" | "cancel" | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const account = session.status === "signed-in" ? session.user.email : m("yourAccount");

  const answer = async (decision: "connect" | "cancel") => {
    setAnswering(decision);
    setError(undefined);
    try {
      window.location.assign(await auth.answerComputerConnection(request, decision, { agentTools }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setAnswering(undefined);
    }
  };

  return (
    <Step
      visual={<ConnectionLogos />}
      title={m("title", { host: request.hostName })}
      actions={
        <>
          <Button size="lg" disabled={answering !== undefined} onClick={() => void answer("cancel")}>
            {m("cancel")}
          </Button>
          <Button variant="primary" size="lg" disabled={answering !== undefined} onClick={() => void answer("connect")}>
            {answering === "connect" ? m("connecting") : m("connect")}
          </Button>
        </>
      }
    >
      <p>{m.rich("body", { account: <b className="font-medium break-all text-ink-2">{account}</b> })}</p>
      {request.offersAgentTools ? (
        <div className="mt-5">
          <CheckboxField checked={agentTools} onChange={setAgentTools}>
            {m.rich("agentTools", { tallyo: <b className="font-semibold text-ink">Tallyo</b> })}
          </CheckboxField>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-4 text-13 text-danger">
          {error}
        </p>
      ) : null}
    </Step>
  );
}

function Connected({ agentTools }: { readonly agentTools: string | undefined }) {
  return (
    <Step
      visual={<ConnectionLogos connected />}
      title={m("connected")}
      actions={
        <ButtonLink to="/" variant="primary" size="lg">
          {m("open")}
        </ButtonLink>
      }
    >
      <p>{m("ready")}</p>
      {agentTools ? (
        <p className="mt-2">
          {m.rich("askThere", { tools: <code className="rounded bg-well px-1 py-0.5 font-mono text-13 text-ink-2">{agentTools}</code> })}
        </p>
      ) : null}
    </Step>
  );
}
