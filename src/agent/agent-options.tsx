import type { AgentUsage, AgentUsageWindow } from "@parlor/chat";
import { type AgentChoiceOption, useChat } from "@parlor/client/react";

import { intlLocale, messages } from "../i18n/index.js";
import { cx } from "../lib/cx.js";
import { ChevronDownIcon } from "./icons.js";
import { ChoiceText, Menu, MenuLabel, MenuRadioItem, MenuSeparator, MenuSwitchItem } from "./menu.js";

const m = messages({
  "zh-TW": {
    model: "模型",
    thinking: "思考強度",
    choose: "選擇 AI",
    offline: " · 離線",
    notReady: " · 尚未就緒",
    week: "1 週",
    hours: "{n} 小時",
    minutes: "{n} 分鐘",
    tomorrow: "明天 {time}",
    usageLeft: "用量：剩余 {percent}%",
    usage: "用量",
    left: "剩余 {percent}%",
    resets: "{time} 重置",
  },
  "zh-CN": {
    model: "模型",
    thinking: "思考强度",
    choose: "选择 AI",
    offline: " · 离线",
    notReady: " · 未就绪",
    week: "1 周",
    hours: "{n} 小时",
    minutes: "{n} 分钟",
    tomorrow: "明天 {time}",
    usageLeft: "用量：剩余 {percent}%",
    usage: "用量",
    left: "剩余 {percent}%",
    resets: "{time} 重置",
  },
  en: {
    model: "Model",
    thinking: "Thinking",
    choose: "Choose AI",
    offline: " · Offline",
    notReady: " · Not ready",
    week: "1 week",
    hours: { one: "{n} hour", other: "{n} hours" },
    minutes: { one: "{n} minute", other: "{n} minutes" },
    tomorrow: "Tomorrow {time}",
    usageLeft: "Usage: {percent}% left",
    usage: "Usage",
    left: "{percent}% left",
    resets: "Resets {time}",
  },
});

export const PILL =
  "inline-flex h-6 max-w-full min-w-0 items-center gap-1 rounded-md bg-well px-1.5 text-12 text-ink-2 transition-colors hover:bg-line-2 hover:text-ink aria-expanded:bg-line-2 aria-expanded:text-ink";

const OPTION_LABELS: Record<string, string> = { model: m("model"), thought_level: m("thinking") };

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
        label={m("choose")}
        side="top"
        className="w-64"
        triggerClassName={cx(PILL, "max-w-32")}
        trigger={
          <>
            <span className="truncate">{agent ? agent.name : m("choose")}</span>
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
              detail={`${choice.hostName}${!choice.online ? m("offline") : !choice.ready ? m("notReady") : ""}`}
            />
          </MenuRadioItem>
        ))}
      </Menu>
      {agent?.problem ? (
        <span className="min-w-0 truncate text-12 text-warn-mute" title={agent.problem}>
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
  const menus = options.filter((option) => option.type !== "boolean");
  const model = menus.find((option) => option.category === "model") ?? menus[0];
  if (!model) return null;
  const thinking = menus.filter((option) => option !== model && option.category === "thought_level");
  const switches = options.filter((option) => option.type === "boolean");
  const shown = [model, ...thinking];
  const on = switches.filter((option) => option.selected === "on").map((option) => shortName(option.name));
  return (
    <Menu
      label={shown.map((option) => `${labelOf(option)}：${valueName(option)}`).join("，")}
      side="top"
      className="w-64"
      triggerClassName={PILL}
      trigger={
        <>
          <span className="truncate">{[...shown.map((option) => shortName(valueName(option))), ...on].join(" · ")}</span>
          <ChevronDownIcon size={12} strokeWidth={2} />
        </>
      }
    >
      {thinking.map((option) => (
        <OptionValues key={option.id} option={option} onSelect={(value) => setOption(option.id, value)} />
      ))}
      {thinking.length > 0 ? <MenuSeparator /> : null}
      <OptionValues option={model} onSelect={(value) => setOption(model.id, value)} />
      {switches.length > 0 ? <MenuSeparator /> : null}
      {switches.map((option) => (
        <MenuSwitchItem key={option.id} checked={option.selected === "on"} onChange={(checked) => setOption(option.id, checked ? "on" : "off")}>
          {option.name}
        </MenuSwitchItem>
      ))}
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
            detail={
              option.category === "model"
                ? undefined
                : (value.description ?? (value.name !== shortName(value.name) ? value.name : undefined))
            }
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
      ? m("week")
      : window.minutes % 60 === 0
        ? m("hours", { n: window.minutes / 60 })
        : m("minutes", { n: window.minutes });
  const model = /^seven_day_(.+)$/.exec(window.id)?.[1];
  return model ? `${length} · ${model.charAt(0).toUpperCase()}${model.slice(1)}` : length;
}

function resetTime(resetsAt: number | undefined, now: number): string {
  if (resetsAt === undefined || resetsAt <= now) return "";
  const when = new Date(resetsAt);
  const time = when.toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const startOf = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
  const days = Math.round((startOf(when) - startOf(new Date(now))) / 86_400_000);
  if (days <= 0) return time;
  if (days === 1) return m("tomorrow", { time });
  return `${when.getMonth() + 1}/${when.getDate()} ${time}`;
}

/** The account's window with the least left: the one that stops a turn first. */
function tightest(usage: AgentUsage): AgentUsageWindow | undefined {
  const account = usage.windows.filter((window) => ACCOUNT_WINDOWS.has(window.id));
  return [...(account.length > 0 ? account : usage.windows)].sort((a, b) => b.used - a.used || a.minutes - b.minutes)[0];
}

const left = (window: AgentUsageWindow) => Math.round((1 - window.used) * 100);

/** What is left of the account's allowance; hovering or focusing it shows every window. */
export function UsageMeter() {
  const { agent } = useChat();
  const usage = agent?.usage;
  const shown = usage && tightest(usage);
  if (!usage || !shown) return null;
  const now = Date.now();
  return (
    <span className="group relative shrink-0">
      <span
        role="img"
        tabIndex={0}
        aria-label={m("usageLeft", { percent: left(shown) })}
        aria-describedby="agent-usage-detail"
        className={cx("grid size-6 cursor-default place-items-center rounded-md text-faint outline-none focus-visible:shadow-focus", shown.used >= LOW && "text-warn-mute")}
      >
        <UsageRing used={shown.used} />
      </span>
      <span
        id="agent-usage-detail"
        role="tooltip"
        className="pointer-events-none invisible absolute right-0 bottom-full z-20 mb-2 w-52 rounded-lg border border-line bg-white p-3 opacity-0 shadow-lg transition-opacity duration-150 group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
      >
        <span className="block text-12 font-medium text-ink">{m("usage")}</span>
        <span className="mt-2 flex flex-col gap-2.5">
          {usage.windows.map((window) => {
            const reset = resetTime(window.resetsAt, now);
            return (
              <span key={window.id} className="flex flex-col">
                <span className="flex items-baseline justify-between gap-3 text-12">
                  <span className="text-mute">{windowLabel(window)}</span>
                  <span className={cx("text-11.5 font-semibold tabular-nums", window.used >= LOW ? "text-warn-mute" : "text-ink")}>{m("left", { percent: left(window) })}</span>
                </span>
                <span className="mt-1 block h-1 overflow-hidden rounded-full bg-well">
                  <span
                    className={cx("block h-full rounded-full", window.used >= LOW ? "bg-warn" : "bg-mute")}
                    style={{ width: `${Math.min(100, Math.max(0, Math.round(window.used * 100)))}%` }}
                  />
                </span>
                {reset ? <span className="mt-1 text-11 text-mute-2">{m("resets", { time: reset })}</span> : null}
              </span>
            );
          })}
        </span>
      </span>
    </span>
  );
}

function UsageRing({ used }: { readonly used: number }) {
  return (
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
          strokeDasharray={`${Math.max(0, 100 - Math.round(used * 100))} 100`}
        />
      </svg>
  );
}
