import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";

import type { GoalSummary } from "../../../actions/goals.js";
import type { MatcherInput } from "../../../analytics/index.js";
import { EVENT_NAME } from "../../../ingest/vocabulary.js";
import { Autocomplete, type AutocompleteItem } from "../../components/ui/autocomplete.js";
import { Button } from "../../components/ui/button.js";
import { CheckboxField, RadioGroup } from "../../components/ui/choice.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { UpgradeDialog } from "../billing/upgrade-dialog.js";
import { errorMessage, formatNumber } from "../../lib/format.js";

const m = messages({
  "zh-TW": {
    eventMissing: "請輸入事件名稱",
    pathMissing: "請輸入頁面路徑",
    eventInvalid: "事件名稱是英文、數字、_ . : - / 和空白，最長 64 字",
    pathInvalid: "路徑以 / 開頭，例如 /pricing*",
    nameMissing: "請輸入名稱",
    edit: "修改目標",
    create: "建立目標",
    cancel: "取消",
    done: "完成",
    save: "儲存",
    name: "名稱",
    namePlaceholder: "例如：完成註冊",
    condition: "完成條件",
    pageview: "瀏覽頁面",
    event: "觸發事件",
    pin: "釘選到總覽",
    pinFailed: "目標已建立，但沒能釘選到總覽：{error}",
    last30: "近 30 天 {n} 次",
    eventName: "事件名稱",
    eventPlaceholder: "例如 sign_up",
    path: "頁面路徑",
    pathPlaceholder: "例如 /pricing 或 /blog/*",
    wildcard: "* 代表任意字元，例如 /pricing* 或 /blog/*/comments。",
  },
  "zh-CN": {
    eventMissing: "请输入事件名称",
    pathMissing: "请输入页面路径",
    eventInvalid: "事件名称只能包含英文字母、数字、_ . : - / 和空格，最长 64 个字符",
    pathInvalid: "路径以 / 开头，例如 /pricing*",
    nameMissing: "请输入名称",
    edit: "编辑目标",
    create: "创建目标",
    cancel: "取消",
    done: "完成",
    save: "保存",
    name: "名称",
    namePlaceholder: "例如：完成注册",
    condition: "完成条件",
    pageview: "浏览页面",
    event: "触发事件",
    pin: "置顶到概览",
    pinFailed: "目标已创建，但未能置顶到概览：{error}",
    last30: "近 30 天 {n} 次",
    eventName: "事件名称",
    eventPlaceholder: "例如 sign_up",
    path: "页面路径",
    pathPlaceholder: "例如 /pricing 或 /blog/*",
    wildcard: "* 代表任意字符，例如 /pricing* 或 /blog/*/comments。",
  },
  en: {
    eventMissing: "Enter an event name",
    pathMissing: "Enter a page path",
    eventInvalid: "Event names use letters, numbers, _ . : - / and spaces, up to 64 characters",
    pathInvalid: "Paths start with /, e.g. /pricing*",
    nameMissing: "Enter a name",
    edit: "Edit goal",
    create: "Create goal",
    cancel: "Cancel",
    done: "Done",
    save: "Save",
    name: "Name",
    namePlaceholder: "e.g. Completed sign-up",
    condition: "Completed when",
    pageview: "A page is viewed",
    event: "An event fires",
    pin: "Pin to overview",
    pinFailed: "The goal was created but couldn't be pinned to the overview: {error}",
    last30: { one: "{n} time in the last 30 days", other: "{n} times in the last 30 days" },
    eventName: "Event name",
    eventPlaceholder: "e.g. sign_up",
    path: "Page path",
    pathPlaceholder: "e.g. /pricing or /blog/*",
    wildcard: "* matches anything, e.g. /pricing* or /blog/*/comments.",
  },
});

export interface GoalPrefill {
  readonly name?: string | undefined;
  readonly match?: MatcherInput | undefined;
}

type Kind = MatcherInput["kind"];

const SUGGESTION_RANGE = { last: "30d" } as const;

interface GoalDialogProps {
  readonly siteId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Starts a new goal from an event. */
  readonly prefill?: GoalPrefill | undefined;
  /** The goal to change instead of creating one. */
  readonly editing?: GoalSummary | undefined;
  readonly onCreated?: ((goal: GoalSummary) => void) | undefined;
}

/**
 * 建立目標 or 修改目標: a name, what completes it (a page path or an event) and, for a new one, whether the overview shows it.
 * The goals page and the overview both open it.
 */
export function GoalDialog(props: GoalDialogProps) {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  const billing = useActionQuery("getBilling", {});
  const goals = useActionQuery("listGoals", { siteId: props.siteId });
  const max = billing.data?.plan.maxGoals ?? null;
  const full = !props.editing && max !== null && (goals.data?.length ?? 0) >= max;
  // Decided as it opens: the goal that fills the plan must not swap its own dialog for the paywall.
  const [paywall, setPaywall] = useState(false);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) {
      setSession((n) => n + 1);
      setPaywall(full);
    }
  }
  if (paywall) return <UpgradeDialog full="goals" open={props.open} onOpenChange={props.onOpenChange} />;
  return <GoalForm key={session} {...props} />;
}

function GoalForm({ siteId, open, onOpenChange, prefill, editing, onCreated }: GoalDialogProps) {
  const formId = useId();
  const site = useActionQuery("getSite", { siteId });
  const pinned = site.data?.pinnedGoals ?? [];

  const start: GoalPrefill | undefined = editing ?? prefill;
  const [name, setName] = useState(start?.name ?? "");
  const [kind, setKind] = useState<Kind>(start?.match?.kind ?? "event");
  const [event, setEvent] = useState(start?.match?.kind === "event" ? start.match.event : "");
  const [path, setPath] = useState(start?.match?.kind === "pageview" ? start.match.path : "");
  const [pin, setPin] = useState(true);
  const [attempted, setAttempted] = useState(false);
  const [created, setCreated] = useState<GoalSummary | null>(null);

  const create = useActionMutation("createGoal");
  const update = useActionMutation("updateGoal");
  const pinGoals = useActionMutation("pinGoals");
  const busy = create.isPending || update.isPending || pinGoals.isPending;

  const target = kind === "event" ? event.trim() : path.trim();
  const targetError = !target
    ? kind === "event"
      ? m("eventMissing")
      : m("pathMissing")
    : kind === "event"
      ? EVENT_NAME.test(target)
        ? null
        : m("eventInvalid")
      : target.startsWith("/")
        ? null
        : m("pathInvalid");
  const nameError = name.trim() ? null : m("nameMissing");

  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    if (created) {
      onOpenChange(false);
      return;
    }
    setAttempted(true);
    if (nameError || targetError) return;
    // The form has no property conditions; a goal being changed keeps its own while its kind stays.
    const where = editing?.match.kind === kind ? editing.match.where : [];
    const match: MatcherInput = kind === "event" ? { kind, event: target, where } : { kind, path: target, where };
    if (editing) {
      const saved = await update.mutateAsync({ siteId, goalId: editing.id, name: name.trim(), match }).catch(() => null);
      if (saved) onOpenChange(false);
      return;
    }
    const goal = await create.mutateAsync({ siteId, name: name.trim(), match }).catch(() => null);
    if (!goal) return;
    setCreated(goal);
    onCreated?.(goal);
    if (pin) {
      const ok = await pinGoals
        .mutateAsync({ siteId, goalIds: [...pinned, goal.id] })
        .then(() => true)
        .catch(() => false);
      if (!ok) return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? m("edit") : m("create")}
      footer={
        <>
          {created ? null : (
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {m("cancel")}
            </Button>
          )}
          <Button type="submit" form={formId} variant="primary" loading={busy}>
            {created ? m("done") : editing ? m("save") : m("create")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(submitEvent) => void submit(submitEvent)} noValidate className="grid gap-3.5">
        <Field label={m("name")} htmlFor={`${formId}-name`} error={attempted ? nameError : null}>
          <Input
            id={`${formId}-name`}
            value={name}
            onChange={(change) => setName(change.target.value)}
            placeholder={m("namePlaceholder")}
            maxLength={80}
            autoFocus
            disabled={Boolean(created)}
            aria-invalid={attempted && nameError ? true : undefined}
          />
        </Field>
        <Field label={m("condition")} error={attempted ? targetError : null}>
          <RadioGroup<Kind>
            label={m("condition")}
            value={kind}
            onChange={setKind}
            options={[
              { value: "pageview", label: m("pageview") },
              { value: "event", label: m("event") },
            ]}
            className="mb-[3px]"
          />
          {kind === "event" ? (
            <EventInput siteId={siteId} value={event} onChange={setEvent} invalid={attempted && Boolean(targetError)} />
          ) : (
            <PathInput siteId={siteId} value={path} onChange={setPath} invalid={attempted && Boolean(targetError)} />
          )}
        </Field>
        {editing ? null : (
          <CheckboxField checked={pin} onChange={setPin} disabled={Boolean(created)}>
            {m("pin")}
          </CheckboxField>
        )}
        {created && pinGoals.error ? <FormError error={new Error(m("pinFailed", { error: errorMessage(pinGoals.error) }))} /> : <FormError error={editing ? update.error : create.error} />}
      </form>
    </Dialog>
  );
}

function useDebounced(value: string, ms = 200): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

function countHint(count: number | undefined) {
  return count === undefined ? undefined : m("last30", { n: formatNumber(count), count });
}

function EventInput({ siteId, value, onChange, invalid }: { readonly siteId: string; readonly value: string; readonly onChange: (value: string) => void; readonly invalid: boolean }) {
  const names = useActionQuery("listEventNames", { siteId, range: SUGGESTION_RANGE });
  const events = (names.data ?? []).filter((item) => !item.name.startsWith("$"));
  const items: AutocompleteItem[] = events.map((item) => ({ value: item.name, hint: formatNumber(item.events) }));
  const exact = events.find((item) => item.name === value.trim());
  return <Autocomplete label={m("eventName")} value={value} onChange={onChange} items={items} placeholder={m("eventPlaceholder")} invalid={invalid} suffix={countHint(exact?.events)} />;
}

function PathInput({ siteId, value, onChange, invalid }: { readonly siteId: string; readonly value: string; readonly onChange: (value: string) => void; readonly invalid: boolean }) {
  const prefix = useDebounced(value.split("*")[0] ?? "");
  const pages = useActionQuery("suggestValues", { siteId, dimension: "page", range: SUGGESTION_RANGE, prefix }, { placeholderData: keepPreviousData });
  const items: AutocompleteItem[] = (pages.data ?? []).map((item) => ({ value: item.name, hint: formatNumber(item.events) }));
  const exact = pages.data?.find((item) => item.name === value.trim());
  return (
    <div className="grid gap-[7px]">
      <Autocomplete label={m("path")} value={value} onChange={onChange} items={items} placeholder={m("pathPlaceholder")} invalid={invalid} suffix={countHint(exact?.events)} />
      <p className="text-12 leading-[18px] text-mute-2">{m("wildcard")}</p>
    </div>
  );
}

