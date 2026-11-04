import type { AgentUsage, AgentUsageWindow } from "@parlor/chat";
import { type AgentChoiceOption, useChat } from "@parlor/client/react";

import { cx } from "../ui.js";
import { ChevronDownIcon } from "./icons.js";
import { ChoiceText, Menu, MenuLabel, MenuRadioItem, MenuSeparator } from "./menu.js";

export const PILL =
  "inline-flex h-7 max-w-full min-w-0 items-center gap-1 rounded-md px-2 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 aria-expanded:bg-zinc-100 aria-expanded:text-zinc-900";

const OPTION_LABELS: Record<string, string> = { model: "模型", thought_level: "思考強度" };

/** "Opus (1M context)" names a value; the qualifier is what the menu's second line is for. */
const shortName = (name: string) => name.replace(/\s*\(.*\)$/, "");

const valueName = (option: AgentChoiceOption) =>
  option.values.find((value) => value.id === option.selected)?.name ?? option.selected;

const labelOf = (option: AgentChoiceOption) => OPTION_LABELS[option.category ?? ""] ?? option.name;

export function AgentPicker() {
  const { agents, agent, choose } = useChat();
  if (agents.length === 0) return null;
  return (
    <>
      <Menu
        label="選擇 AI"
        side="top"
        className="w-64"
        triggerClassName={cx(PILL, "max-w-32")}
        trigger={
          <>
            <span className="truncate">{agent ? agent.name : "選擇 AI"}</span>
            <ChevronDownIcon size={12} strokeWidth={2} />
          </>
        }
      >
        {agents.map((choice) => (
          <MenuRadioItem
            key={choice.key}
            checked={choice.key === agent?.key}
            disabled={!choice.online || !choice.ready}
            onSelect={() => choose(choice.key)}
          >
            <ChoiceText
              name={choice.name}
              detail={`${choice.hostName}${!choice.online ? " · 離線" : !choice.ready ? " · 尚未就緒" : ""}`}
            />
          </MenuRadioItem>
        ))}
      </Menu>
      {agent?.problem ? (
        <span className="min-w-0 truncate text-xs text-amber-700" title={agent.problem}>
          {agent.problem}
        </span>
      ) : null}
    </>
  );
}

/** The chosen agent's model and how hard it thinks, behind one pill. */
export function OptionPicker() {
  const { agent, setOption } = useChat();
  const options = agent?.options ?? [];
  const model = options.find((option) => option.category === "model") ?? options[0];
  if (!model) return null;
  const thinking = options.filter((option) => option !== model && option.category === "thought_level");
  const shown = [model, ...thinking];
  return (
    <Menu
      label={shown.map((option) => `${labelOf(option)}：${valueName(option)}`).join("，")}
      side="top"
      className="w-64"
      triggerClassName={PILL}
      trigger={
        <>
          <span className="truncate">{shown.map((option) => shortName(valueName(option))).join(" · ")}</span>
          <ChevronDownIcon size={12} strokeWidth={2} />
        </>
      }
    >
      {thinking.map((option) => (
        <OptionValues key={option.id} option={option} onSelect={(value) => setOption(option.id, value)} />
      ))}
      {thinking.length > 0 ? <MenuSeparator /> : null}
      <OptionValues option={model} onSelect={(value) => setOption(model.id, value)} />
    </Menu>
  );
}

function OptionValues({
  option,
  onSelect,
}: {
  readonly option: AgentChoiceOption;
  readonly onSelect: (value: string) => void;
}) {
  return (
    <div role="group" aria-label={labelOf(option)} className="flex flex-col">
      <MenuLabel>{labelOf(option)}</MenuLabel>
      {option.values.map((value) => (
        <MenuRadioItem key={value.id} checked={value.id === option.selected} onSelect={() => onSelect(value.id)}>
          <ChoiceText
            name={shortName(value.name)}
            detail={value.description ?? (value.name !== shortName(value.name) ? value.name : undefined)}
          />
        </MenuRadioItem>
      ))}
    </div>
  );
}

const ACCOUNT_WINDOWS = new Set(["five_hour", "seven_day"]);
const LOW = 0.85;

function windowLabel(window: AgentUsageWindow): string {
  const length =
    window.minutes === 7 * 24 * 60
      ? "1 週"
      : window.minutes % 60 === 0
        ? `${window.minutes / 60} 小時`
        : `${window.minutes} 分鐘`;
  const model = /^seven_day_(.+)$/.exec(window.id)?.[1];
  return model ? `${length} · ${model.charAt(0).toUpperCase()}${model.slice(1)}` : length;
}

function resetTime(resetsAt: number | undefined, now: number): string {
  if (resetsAt === undefined || resetsAt <= now) return "";
  const when = new Date(resetsAt);
  const time = when.toLocaleTimeString("zh-TW", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const startOf = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  const days = Math.round((startOf(when) - startOf(new Date(now))) / 86_400_000);
  if (days <= 0) return time;
  if (days === 1) return `明天 ${time}`;
  return `${when.getMonth() + 1}/${when.getDate()} ${time}`;
}

/** The account's window with the least left: the one that stops a turn first. */
function tightest(usage: AgentUsage): AgentUsageWindow | undefined {
  const account = usage.windows.filter((window) => ACCOUNT_WINDOWS.has(window.id));
  return [...(account.length > 0 ? account : usage.windows)].sort((a, b) => b.used - a.used || a.minutes - b.minutes)[0];
}

const left = (window: AgentUsageWindow) => Math.round((1 - window.used) * 100);

/** What is left of the account's allowance; every window is in its tooltip. */
export function UsageMeter() {
  const { agent } = useChat();
  const usage = agent?.usage;
  const shown = usage && tightest(usage);
  if (!usage || !shown) return null;
  const now = Date.now();
  const detail = usage.windows
    .map((window) => {
      const reset = resetTime(window.resetsAt, now);
      return `${windowLabel(window)}：剩 ${left(window)}%${reset ? `（${reset} 重置）` : ""}`;
    })
    .join("\n");
  return (
    <span
      role="img"
      aria-label={`用量：剩 ${left(shown)}%`}
      title={`用量\n${detail}`}
      className={cx("grid size-7 shrink-0 cursor-default place-items-center text-zinc-400", shown.used >= LOW && "text-amber-600")}
    >
      <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden="true">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity={0.25} strokeWidth={2} />
        <circle
          cx="8"
          cy="8"
          r="6"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${Math.max(0, 100 - Math.round(shown.used * 100))} 100`}
        />
      </svg>
    </span>
  );
}
