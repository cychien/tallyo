import type { AgentConfirmation, ChatItem } from "@parlor/client/react";

type Item = ChatItem<AgentConfirmation>;

interface Names {
  readonly hostName: (hostId: string) => string | undefined;
}

/** What the newest turn is doing, in words, for the line under it; no words while the agent starts up. */
export function turnStage(
  items: readonly Item[],
  names: Names,
): { readonly turnId: string; readonly label: string | undefined } | undefined {
  const prompt = [...items].reverse().find((item): item is Extract<Item, { kind: "prompt" }> => item.kind === "prompt");
  if (!prompt) return undefined;
  const { hostId } = prompt.agent;
  const turnId = prompt.turnId;
  if (prompt.sending) return { turnId, label: "傳送中" };
  if (prompt.state === "queued") return { turnId, label: `等待 ${names.hostName(hostId) ?? "你的電腦"} 接手` };
  const own = items.filter((item) => item.turnId === turnId && item.kind !== "prompt");
  if (own.length === 0) return { turnId, label: undefined };
  const last = own.at(-1)!;
  if (last.kind === "reasoning" && last.streaming) return { turnId, label: "思考中" };
  return { turnId, label: "處理中" };
}
