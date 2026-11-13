import { type AgentChoice, type ConnectOption, useChat } from "@parlor/client/react";
import { useState } from "react";

import { errorMessage } from "../lib/format.js";
import { PRIMARY, SECONDARY } from "./chat-items.js";
import { ComputerIcon, Spinner } from "./icons.js";
import { CommandBlock, Panel } from "./panel.js";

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
      <code className="rounded bg-well px-1 py-0.5 font-mono text-12 text-ink-2">{outside.name}</code>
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
      <span className="truncate text-13 font-medium text-ink">
        {agent.hostName}
        {online ? null : <span className="ml-1.5 text-12 font-normal text-faint">離線</span>}
      </span>
      {outside ? (
        <span className="flex flex-col gap-1 text-12 text-mute-2">
          <span>在本機的 {outside.agents} 提到這個關鍵詞，就能操作 Tallyo：</span>
          <code className="w-fit rounded bg-well px-1.5 py-0.5 font-mono text-12 text-ink-2">{outside.name}</code>
          <span>例：「用 {outside.name} 比較這週和上週的訪客」</span>
        </span>
      ) : null}
    </div>
  );
}

/** Starts the host on this computer, where the shell can run one. */
export function ConnectHere({ start, label = "使用這台電腦上的 AI" }: { readonly start: () => Promise<void>; readonly label?: string }) {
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
      {label}
    </button>
  );
}

/** The chosen agent's computer is offline: prompts only queue until it is back, so say how to bring it back. */
export function HostOfflineCard() {
  const { agent, agents, hosts, connect, choose } = useChat();
  if (!agent) return null;
  const host = hosts.find((candidate) => candidate.id === hostOf(agent));
  if (!host || host.online) return null;
  const elsewhere = agents.find((choice) => choice.online && hostOf(choice) !== host.id);
  return <HostOffline hostName={host.name} connect={connect} elsewhere={elsewhere} onChoose={choose} />;
}

export function HostOffline({
  hostName,
  connect,
  elsewhere,
  onChoose,
}: {
  readonly hostName: string;
  readonly connect: ConnectOption;
  readonly elsewhere: AgentChoice | undefined;
  readonly onChoose: (agentKey: string) => void;
}) {
  return (
    <Panel title={`${hostName} 目前離線`}>
      <p>Tallyo 在 {hostName} 上執行。它連上之前，送出的訊息會先排隊，連上後自動繼續。</p>
      {connect.kind === "here" ? (
        <>
          <p>如果這台就是 {hostName}，重新啟動它的連線：</p>
          <div className="pt-1">
            <ConnectHere start={connect.start} label="重新連線這台電腦" />
          </div>
        </>
      ) : (
        <>
          <p>請確認 {hostName} 已開機並連上網路。電腦開著卻還是離線的話，在它的終端機執行：</p>
          <CommandBlock command={connect.command} />
        </>
      )}
      {elsewhere ? (
        <div className="pt-1">
          <button type="button" onClick={() => onChoose(elsewhere.key)} className={SECONDARY}>
            改用 {elsewhere.hostName} 上的 {elsewhere.name}
          </button>
        </div>
      ) : null}
    </Panel>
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
        中斷後，這裡的 Tallyo 不能再使用這台電腦上的 AI
        {outside ? `，這台電腦上的 ${outside.agents} 也不能再操作 Tallyo` : ""}
        。之後想再用，在那台電腦上重新執行連接指令即可。
      </p>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} disabled={pending} className={SECONDARY}>
          取消
        </button>
        <button type="button" onClick={run} disabled={pending} className={`${PRIMARY} bg-danger enabled:hover:bg-danger-ink`}>
          {pending ? <Spinner size={14} /> : null}
          中斷連線
        </button>
      </div>
    </Panel>
  );
}
