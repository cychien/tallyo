import { type AgentChoice, type ConnectOption, useChat } from "@parlor/client/react";
import { useState } from "react";

import { messages } from "../i18n/index.js";
import { errorMessage } from "../lib/format.js";
import { PRIMARY, SECONDARY } from "./chat-items.js";
import { ComputerIcon, Spinner } from "./icons.js";
import { CommandBlock, Panel } from "./panel.js";

const m = messages({
  "zh-TW": {
    separator: "、",
    outsideHint: "也可以在本機的 {agents} 裡提到 {keyword}，讓它直接操作 Tallyo。",
    offline: "離線",
    keywordHint: "在本機的 {agents} 提到這個關鍵詞，就能操作 Tallyo：",
    keywordExample: "例：「用 {name} 比較這週和上週的訪客」",
    useHere: "使用這台電腦上的 AI",
    offlineTitle: "{host} 目前離線",
    offlineBody: "Tallyo 在 {host} 上執行。它連上之前，送出的訊息會先排隊，連上後自動繼續。",
    restartHere: "如果這台就是 {host}，重新啟動它的連線：",
    reconnect: "重新連線這台電腦",
    checkOnline: "請確認 {host} 已開機並連上網路。電腦開著卻還是離線的話，在它的終端機執行：",
    useElsewhere: "改用 {host} 上的 {agent}",
    disconnectTitle: "中斷與 {host} 的連線？",
    disconnectBody: "中斷後，這裡的 Tallyo 不能再使用這台電腦上的 AI。之後想再用，在那台電腦上重新執行連接指令即可。",
    disconnectBodyOutside: "中斷後，這裡的 Tallyo 不能再使用這台電腦上的 AI，這台電腦上的 {agents} 也不能再操作 Tallyo。之後想再用，在那台電腦上重新執行連接指令即可。",
    cancel: "取消",
    disconnect: "中斷連線",
  },
  "zh-CN": {
    separator: "、",
    outsideHint: "也可以在本地的 {agents} 里提到 {keyword}，让它直接操作 Tallyo。",
    offline: "离线",
    keywordHint: "在本地的 {agents} 中提到这个关键词，就能操作 Tallyo：",
    keywordExample: "例如：“用 {name} 对比这周和上周的访客”",
    useHere: "使用这台电脑上的 AI",
    offlineTitle: "{host} 当前离线",
    offlineBody: "Tallyo 在 {host} 上运行。连上之前，发出的消息会先排队，连上后自动继续。",
    restartHere: "如果这台就是 {host}，重新启动它的连接：",
    reconnect: "重新连接这台电脑",
    checkOnline: "请确认 {host} 已开机并联网。如果电脑开着却仍然离线，在它的终端中运行：",
    useElsewhere: "改用 {host} 上的 {agent}",
    disconnectTitle: "断开与 {host} 的连接？",
    disconnectBody: "断开后，这里的 Tallyo 将无法再使用这台电脑上的 AI。之后想再用，在那台电脑上重新运行连接命令即可。",
    disconnectBodyOutside: "断开后，这里的 Tallyo 将无法再使用这台电脑上的 AI，这台电脑上的 {agents} 也无法再操作 Tallyo。之后想再用，在那台电脑上重新运行连接命令即可。",
    cancel: "取消",
    disconnect: "断开连接",
  },
  en: {
    separator: ", ",
    outsideHint: " You can also mention {keyword} in {agents} on this computer to have it work in Tallyo directly.",
    offline: "Offline",
    keywordHint: "Mention this keyword in {agents} on this computer to work in Tallyo:",
    keywordExample: "E.g. “Use {name} to compare visitors this week with last week”",
    useHere: "Use the AI on this computer",
    offlineTitle: "{host} is offline",
    offlineBody: "Tallyo runs on {host}. Until it connects, messages you send wait in a queue and continue once it's back.",
    restartHere: "If this is {host}, restart its connection:",
    reconnect: "Reconnect this computer",
    checkOnline: "Make sure {host} is on and online. If it's on but still offline, run this in its terminal:",
    useElsewhere: "Use {agent} on {host} instead",
    disconnectTitle: "Disconnect from {host}?",
    disconnectBody: "Once disconnected, Tallyo here can no longer use the AI on that computer. To use it again, rerun the connect command on that computer.",
    disconnectBodyOutside: "Once disconnected, Tallyo here can no longer use the AI on that computer, and {agents} on that computer can no longer work in Tallyo. To use it again, rerun the connect command on that computer.",
    cancel: "Cancel",
    disconnect: "Disconnect",
  },
});

export const hostOf = (agent: AgentChoice) => agent.key.slice(0, agent.key.indexOf("/"));

/** The coding agents on the chosen agent's computer that may use the app outside this sidebar. */
function useOutside(): { readonly name: string; readonly agents: string } | undefined {
  const { agents, agent } = useChat();
  if (!agent) return undefined;
  const outside = agents.filter((choice) => hostOf(choice) === hostOf(agent) && choice.outsideName !== undefined);
  const name = outside[0]?.outsideName;
  return name ? { name, agents: outside.map((choice) => choice.name).join(m("separator")) } : undefined;
}

/** The other way to use the app, as a sentence to end a paragraph: from the coding agents on the computer. */
export function OutsideHint() {
  const outside = useOutside();
  if (!outside) return null;
  return (
    <>
      {m.rich("outsideHint", {
        agents: outside.agents,
        keyword: <code className="rounded bg-well px-1 py-0.5 font-mono text-12 text-ink-2">{outside.name}</code>,
      })}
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
        {online ? null : <span className="ml-1.5 text-12 font-normal text-faint">{m("offline")}</span>}
      </span>
      {outside ? (
        <span className="flex flex-col gap-1 text-12 text-mute-2">
          <span>{m("keywordHint", { agents: outside.agents })}</span>
          <code className="w-fit rounded bg-well px-1.5 py-0.5 font-mono text-12 text-ink-2">{outside.name}</code>
          <span>{m("keywordExample", { name: outside.name })}</span>
        </span>
      ) : null}
    </div>
  );
}

/** Starts the host on this computer, where the shell can run one. */
export function ConnectHere({ start, label = m("useHere") }: { readonly start: () => Promise<void>; readonly label?: string }) {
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
    <Panel title={m("offlineTitle", { host: hostName })}>
      <p>{m("offlineBody", { host: hostName })}</p>
      {connect.kind === "here" ? (
        <>
          <p>{m("restartHere", { host: hostName })}</p>
          <div className="pt-1">
            <ConnectHere start={connect.start} label={m("reconnect")} />
          </div>
        </>
      ) : (
        <>
          <p>{m("checkOnline", { host: hostName })}</p>
          <CommandBlock command={connect.command} />
        </>
      )}
      {elsewhere ? (
        <div className="pt-1">
          <button type="button" onClick={() => onChoose(elsewhere.key)} className={SECONDARY}>
            {m("useElsewhere", { host: elsewhere.hostName, agent: elsewhere.name })}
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
    <Panel title={m("disconnectTitle", { host: agent.hostName })} onClose={onClose}>
      <p>{outside ? m("disconnectBodyOutside", { agents: outside.agents }) : m("disconnectBody")}</p>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onClose} disabled={pending} className={SECONDARY}>
          {m("cancel")}
        </button>
        <button type="button" onClick={run} disabled={pending} className={`${PRIMARY} bg-danger enabled:hover:bg-danger-ink`}>
          {pending ? <Spinner size={14} /> : null}
          {m("disconnect")}
        </button>
      </div>
    </Panel>
  );
}
