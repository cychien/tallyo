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
import { errorMessage, formatNumber } from "../../lib/format.js";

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
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((n) => n + 1);
  }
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
      ? "請輸入事件名稱"
      : "請輸入頁面路徑"
    : kind === "event"
      ? EVENT_NAME.test(target)
        ? null
        : "事件名稱是英文、數字、_ . : - / 和空白，最長 64 字"
      : target.startsWith("/")
        ? null
        : "路徑以 / 開頭，例如 /pricing*";
  const nameError = name.trim() ? null : "請輸入名稱";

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
      title={editing ? "修改目標" : "建立目標"}
      footer={
        <>
          {created ? null : (
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              取消
            </Button>
          )}
          <Button type="submit" form={formId} variant="primary" loading={busy}>
            {created ? "完成" : editing ? "儲存" : "建立目標"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={(submitEvent) => void submit(submitEvent)} noValidate className="grid gap-3.5">
        <Field label="名稱" htmlFor={`${formId}-name`} error={attempted ? nameError : null}>
          <Input
            id={`${formId}-name`}
            value={name}
            onChange={(change) => setName(change.target.value)}
            placeholder="例如：完成註冊"
            maxLength={80}
            autoFocus
            disabled={Boolean(created)}
            aria-invalid={attempted && nameError ? true : undefined}
          />
        </Field>
        <Field label="完成條件" error={attempted ? targetError : null}>
          <RadioGroup<Kind>
            label="完成條件"
            value={kind}
            onChange={setKind}
            options={[
              { value: "pageview", label: "瀏覽頁面" },
              { value: "event", label: "觸發事件" },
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
            釘選到總覽
          </CheckboxField>
        )}
        {created && pinGoals.error ? <FormError error={new Error(`目標已建立，但沒能釘選到總覽：${errorMessage(pinGoals.error)}`)} /> : <FormError error={editing ? update.error : create.error} />}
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
  return count === undefined ? undefined : `近 30 天 ${formatNumber(count)} 次`;
}

function EventInput({ siteId, value, onChange, invalid }: { readonly siteId: string; readonly value: string; readonly onChange: (value: string) => void; readonly invalid: boolean }) {
  const names = useActionQuery("listEventNames", { siteId, range: SUGGESTION_RANGE });
  const events = (names.data ?? []).filter((item) => !item.name.startsWith("$"));
  const items: AutocompleteItem[] = events.map((item) => ({ value: item.name, hint: formatNumber(item.events) }));
  const exact = events.find((item) => item.name === value.trim());
  return <Autocomplete label="事件名稱" value={value} onChange={onChange} items={items} placeholder="例如 sign_up" invalid={invalid} suffix={countHint(exact?.events)} />;
}

function PathInput({ siteId, value, onChange, invalid }: { readonly siteId: string; readonly value: string; readonly onChange: (value: string) => void; readonly invalid: boolean }) {
  const prefix = useDebounced(value.split("*")[0] ?? "");
  const pages = useActionQuery("suggestValues", { siteId, dimension: "page", range: SUGGESTION_RANGE, prefix }, { placeholderData: keepPreviousData });
  const items: AutocompleteItem[] = (pages.data ?? []).map((item) => ({ value: item.name, hint: formatNumber(item.events) }));
  const exact = pages.data?.find((item) => item.name === value.trim());
  return (
    <div className="grid gap-[7px]">
      <Autocomplete label="頁面路徑" value={value} onChange={onChange} items={items} placeholder="例如 /pricing 或 /blog/*" invalid={invalid} suffix={countHint(exact?.events)} />
      <p className="text-12 leading-[18px] text-mute-2">* 代表任意字元，例如 /pricing* 或 /blog/*/comments。</p>
    </div>
  );
}

