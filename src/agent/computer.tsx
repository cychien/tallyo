import { type AgentChoice, useChat } from "@parlor/client/react";
import { useState } from "react";

import { errorMessage } from "../ui.js";
import { PRIMARY, SECONDARY } from "./chat-items.js";
import { Spinner } from "./icons.js";
import { Panel } from "./panel.js";

export const hostOf = (agent: AgentChoice) => agent.key.slice(0, agent.key.indexOf("/"));

/** The coding agents on the chosen agent's computer that may use the app outside this sidebar. */
function useOutside(): { readonly name: string; readonly agents: string } | undefined {
  const { agents, agent } = useChat();
  if (!agent) return undefined;
  const outside = agents.filter((choice) => hostOf(choice) === hostOf(agent) && choice.outsideName !== undefined);
  const name = outside[0]?.outsideName;
  return name ? { name, agents: outside.map((choice) => choice.name).join("、") } : undefined;
}

/** The other way to use the app, as a sentence to end a paragraph: from the coding agents on the computer. */
export function OutsideHint() {
  const outside = useOutside();
  if (!outside) return null;
  return (
    <>
      也可以在本機的 {outside.agents} 裡提到{" "}
      <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[11px] text-zinc-700">{outside.name}</code>
      ，讓它直接操作 Tallyo。
    </>
  );
}

/** The chosen agent's computer, for the ⋯ menu: whether it is online and the keyword that reaches the app. */
export function ComputerSummary() {
  const { agent, hosts } = useChat();
  const outside = useOutside();
  if (!agent) return null;
  const online = hosts.find((host) => host.id === hostOf(agent))?.online === true;
  return (
    <div className="flex flex-col gap-1.5 px-2 py-2">
      <span className="truncate text-[13px] font-medium text-zinc-900">
        {agent.hostName}
        {online ? null : <span className="ml-1.5 text-xs font-normal text-zinc-400">離線</span>}
      </span>
      {outside ? (
        <span className="flex flex-col gap-1 text-[11px] leading-4 text-zinc-500">
          <span>在本機的 {outside.agents} 提到這個關鍵詞，就能操作 Tallyo：</span>
          <code className="w-fit rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700">{outside.name}</code>
          <span>例：「用 {outside.name} 比較這週和上週的訪客」</span>
        </span>
      ) : null}
    </div>
  );
}

/** Ends the chosen agent's computer's connection, after saying everything it takes away. */
export function DisconnectPanel({ onClose }: { readonly onClose: () => void }) {
  const { agent, disconnect } = useChat();
  const outside = useOutside();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  if (!agent) return null;
  const run = () => {
    setPending(true);
    setError(undefined);
    disconnect(hostOf(agent))
      .then(onClose)
      .catch((cause: unknown) => setError(errorMessage(cause)))
      .finally(() => setPending(false));
  };
  return (
    <Panel title={`中斷與 ${agent.hostName} 的連線？`} onClose={onClose}>
      <p>
        中斷後，這裡的 AI 助理不能再使用這台電腦上的 AI
        {outside ? `，這台電腦上的 ${outside.agents} 也不能再操作 Tallyo` : ""}
        。之後想再用，在那台電腦上重新執行連接指令即可。
      </p>
      {error ? (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} disabled={pending} className={SECONDARY}>
          取消
        </button>
        <button type="button" onClick={run} disabled={pending} className={`${PRIMARY} bg-red-600 enabled:hover:bg-red-700`}>
          {pending ? <Spinner size={14} /> : null}
          中斷連線
        </button>
      </div>
    </Panel>
  );
}
