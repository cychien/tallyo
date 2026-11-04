import type { AgentConfirmation, ChatItem } from "@parlor/client/react";
import { describe, expect, test } from "vitest";

import { turnStage } from "./turn-stage.js";

type Item = ChatItem<AgentConfirmation>;

const names = {
  hostName: (hostId: string) => (hostId === "mac" ? "Justin's Mac" : undefined),
  agentName: (hostId: string, agentId: string) => (hostId === "mac" && agentId === "claude" ? "Claude Code" : undefined),
};

const prompt = (turnId: string, state: "queued" | "running" | "done", sending = false) =>
  ({
    kind: "prompt",
    id: `${turnId}-prompt`,
    turnId,
    text: "hi",
    agent: { hostId: "mac", agentId: "claude" },
    state,
    failure: undefined,
    mine: true,
    ...(sending ? { sending: true } : {}),
  }) as unknown as Item;

const reasoning = (turnId: string, streaming: boolean) =>
  ({ kind: "reasoning", id: `${turnId}-r`, turnId, text: "…", streaming, interrupted: false }) as unknown as Item;

const tool = (turnId: string) =>
  ({ kind: "tool", id: `${turnId}-t`, turnId, title: "listSites", tool: undefined, status: "running", detail: undefined }) as unknown as Item;

describe("the stage of the newest turn", () => {
  test("walks from sending, to waiting for the computer, to the agent getting ready", () => {
    expect(turnStage([prompt("u1", "queued", true)], names)).toEqual({ turnId: "u1", label: "傳送中" });
    expect(turnStage([prompt("u1", "queued")], names)).toEqual({ turnId: "u1", label: "等待 Justin's Mac 接手" });
    expect(turnStage([prompt("u1", "running")], names)).toEqual({ turnId: "u1", label: "Claude Code 準備中" });
  });

  test("says it is thinking while its thinking streams, and working once it acts", () => {
    expect(turnStage([prompt("u1", "running"), reasoning("u1", true)], names)?.label).toBe("思考中");
    expect(turnStage([prompt("u1", "running"), reasoning("u1", false), tool("u1")], names)?.label).toBe("處理中");
  });

  test("reads only the newest turn, and names an unknown computer plainly", () => {
    const earlier = [prompt("u1", "done"), tool("u1")];
    const unknown = { ...(prompt("u2", "queued") as object), agent: { hostId: "pc", agentId: "codex" } } as unknown as Item;
    expect(turnStage([...earlier, prompt("u2", "running")], names)).toEqual({ turnId: "u2", label: "Claude Code 準備中" });
    expect(turnStage([...earlier, unknown], names)?.label).toBe("等待 你的電腦 接手");
    expect(turnStage([], names)).toBeUndefined();
  });
});
