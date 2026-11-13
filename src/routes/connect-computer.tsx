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
import { cx } from "../lib/cx.js";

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
      <section aria-label="連接電腦">
        {!connection ? (
          <Step icon={Alert02Icon} tone="danger" title="這個連結不完整">
            請在你的電腦上重新執行 connect 指令。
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
  const account = session.status === "signed-in" ? session.user.email : "你的帳號";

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
      title={`連接 ${request.hostName}？`}
      actions={
        <>
          <Button size="lg" disabled={answering !== undefined} onClick={() => void answer("cancel")}>
            取消
          </Button>
          <Button variant="primary" size="lg" disabled={answering !== undefined} onClick={() => void answer("connect")}>
            {answering === "connect" ? "連接中…" : "連接"}
          </Button>
        </>
      }
    >
      <p>
        連接後，<b className="font-medium break-all text-ink-2">{account}</b> 在問 Tallyo 的提問，會交給這台電腦上的 Claude Code 或 Codex 處理。請確認是你剛執行
        connect 的電腦。
      </p>
      {request.offersAgentTools ? (
        <div className="mt-5">
          <CheckboxField checked={agentTools} onChange={setAgentTools}>
            也讓這台電腦上的 Claude Code 和 Codex，在你提到 <b className="font-semibold text-ink">Tallyo</b> 時使用它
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
      title="電腦已連接"
      actions={
        <ButtonLink to="/" variant="primary" size="lg">
          前往 Tallyo
        </ButtonLink>
      }
    >
      <p>你電腦上的 Claude Code 或 Codex 已經可以在問 Tallyo 裡使用。</p>
      {agentTools ? (
        <p className="mt-2">
          在那台電腦的 Claude Code 或 Codex 裡，也可以請它「用{" "}
          <code className="rounded bg-well px-1 py-0.5 font-mono text-13 text-ink-2">{agentTools}</code> 幫我…」。
        </p>
      ) : null}
    </Step>
  );
}
