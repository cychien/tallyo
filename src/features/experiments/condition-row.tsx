import { useActionQuery } from "@parlor/client/react";
import { Cancel01Icon, PlusIcon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";

import { type DimensionName, type Filter, OPERATORS, type Operator } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { IconButton } from "../../components/ui/button.js";
import { Select, type SelectOption } from "../../components/ui/select.js";
import { SuggestInput } from "../../components/ui/suggest-input.js";
import { messages, t } from "../../i18n/index.js";
import { formatNumber } from "../../lib/format.js";
import { SUGGESTION_RANGE, useDebounced } from "../funnels/step-fields.js";
import { dimensionLabel } from "../report/toolbar.js";
import { type ConditionDraft, emptyCondition } from "./model.js";

const m = messages({
  "zh-TW": {
    dimension: "維度",
    op: "條件",
    value: "值",
    valuePlaceholder: "輸入或選擇一個值",
    regexPlaceholder: "例如 ^/blog/",
    choose: "選擇",
    remove: "移除條件",
    add: "條件",
  },
  en: {
    dimension: "Dimension",
    op: "Condition",
    value: "Value",
    valuePlaceholder: "Type or pick a value",
    regexPlaceholder: "e.g. ^/blog/",
    choose: "Choose",
    remove: "Remove condition",
    add: "Condition",
  },
});

/** Every dimension a report filters by, in the sidebar's reading order: where people came from, then where they went. */
const DIMENSION_ORDER: readonly DimensionName[] = [
  "channel",
  "source",
  "referrer",
  "search_keyword",
  "link",
  "link_owner",
  "link_tag",
  "utm_source",
  "utm_medium",
  "campaign",
  "utm_content",
  "utm_term",
  "landing_page",
  "page",
  "hostname",
  "country",
  "region",
  "city",
  "event",
];

const DIMENSION_OPTIONS: readonly SelectOption<DimensionName>[] = DIMENSION_ORDER.map((name) => ({ value: name, label: t(`dimension.${name}`) }));
const OPERATOR_OPTIONS: readonly SelectOption<Operator>[] = OPERATORS.map((name) => ({ value: name, label: t(`op.${name}`) }));

/** Conditions that AND together, each a dimension, an operator and one value, with suggestions from the site's data. */
export function ConditionList({
  siteId,
  conditions,
  onChange,
  invalid = false,
}: {
  readonly siteId: string;
  readonly conditions: readonly ConditionDraft[];
  readonly onChange: (conditions: readonly ConditionDraft[]) => void;
  readonly invalid?: boolean;
}) {
  const set = (index: number, patch: Partial<ConditionDraft>) =>
    onChange(conditions.map((condition, i) => (i === index ? { id: condition.id, dimension: condition.dimension, op: condition.op, value: condition.value, ...patch } : condition)));
  return (
    <div className="grid gap-1.5">
      {conditions.map((condition, index) => (
        <div key={condition.id} className="flex items-center gap-1.5">
          {condition.saved && !editable(condition.saved) ? (
            <SavedCondition filter={condition.saved} />
          ) : (
            <ConditionRow siteId={siteId} condition={condition} invalid={invalid && condition.value.trim() === ""} onChange={(patch) => set(index, patch)} />
          )}
          <IconButton icon={Cancel01Icon} label={m("remove")} size="sm" onClick={() => onChange(conditions.filter((_, i) => i !== index))} className="text-faint" />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...conditions, emptyCondition(conditions.at(-1)?.dimension)])}
        className="-ml-2 flex h-6 w-fit items-center gap-1.5 rounded-md px-2 text-12.5 font-medium text-mute outline-none hover:bg-well hover:text-ink focus-visible:shadow-focus"
      >
        <Icon icon={PlusIcon} size={13} />
        {m("add")}
      </button>
    </div>
  );
}

/** Whether the form can show a saved filter: one value on a dimension it lists. */
function editable(filter: Filter): boolean {
  return typeof filter.dimension === "string" && DIMENSION_ORDER.includes(filter.dimension) && filter.values.length === 1;
}

/** A saved condition the form cannot show, such as an event property or several values: kept as it is, or removed. */
function SavedCondition({ filter }: { readonly filter: Filter }) {
  return (
    <span className="flex h-9 min-w-0 flex-1 items-center rounded-field bg-sunk px-3 text-13.5 text-ink-2 shadow-field">
      <span className="truncate">{`${dimensionLabel(filter.dimension)} ${t(`op.${filter.op}`)} ${filter.values.join("、")}`}</span>
    </span>
  );
}

function ConditionRow({
  siteId,
  condition,
  invalid,
  onChange,
}: {
  readonly siteId: string;
  readonly condition: ConditionDraft;
  readonly invalid: boolean;
  readonly onChange: (patch: Partial<ConditionDraft>) => void;
}) {
  const picksId = (condition.dimension === "link" || condition.dimension === "link_owner") && (condition.op === "is" || condition.op === "is_not");
  return (
    <>
      <Select label={m("dimension")} value={condition.dimension} onChange={(dimension) => onChange({ dimension, value: "" })} options={DIMENSION_OPTIONS} className="w-[132px] shrink-0" />
      <Select label={m("op")} value={condition.op} onChange={(op) => onChange({ op })} options={OPERATOR_OPTIONS} className="w-[96px] shrink-0" />
      {picksId ? (
        <LinkValue siteId={siteId} dimension={condition.dimension as "link" | "link_owner"} value={condition.value} invalid={invalid} onChange={(value) => onChange({ value })} />
      ) : (
        <SuggestedValue siteId={siteId} condition={condition} invalid={invalid} onChange={(value) => onChange({ value })} />
      )}
    </>
  );
}

function SuggestedValue({ siteId, condition, invalid, onChange }: { readonly siteId: string; readonly condition: ConditionDraft; readonly invalid: boolean; readonly onChange: (value: string) => void }) {
  const prefix = useDebounced(condition.op === "is" || condition.op === "is_not" ? condition.value.trim() : "", 200);
  const values = useActionQuery(
    "suggestValues",
    { siteId, dimension: condition.dimension, range: SUGGESTION_RANGE, prefix },
    { enabled: condition.op !== "regex", placeholderData: keepPreviousData },
  );
  const suggestions = condition.op === "regex" ? [] : (values.data ?? []).filter((row) => row.name).map((row) => ({ value: row.name, hint: formatNumber(row.events) }));
  return (
    <SuggestInput
      label={m("value")}
      value={condition.value}
      onChange={onChange}
      suggestions={suggestions}
      filter={condition.op === "contains"}
      placeholder={condition.op === "regex" ? m("regexPlaceholder") : m("valuePlaceholder")}
      invalid={invalid}
      className="w-0 flex-1"
    />
  );
}

/** A link or a link owner is stored by id, so it is picked from the site's list by name. */
function LinkValue({
  siteId,
  dimension,
  value,
  invalid,
  onChange,
}: {
  readonly siteId: string;
  readonly dimension: "link" | "link_owner";
  readonly value: string;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
}) {
  const list = useActionQuery("listLinks", { siteId });
  const options = dimension === "link" ? (list.data?.links ?? []).map((link) => ({ value: link.id as string, label: link.name })) : (list.data?.owners ?? []).map((owner) => ({ value: owner.id as string, label: owner.name }));
  return (
    <Select
      label={m("value")}
      value={value || null}
      onChange={onChange}
      options={options}
      placeholder={m("choose")}
      className={invalid ? "w-0 flex-1 shadow-[inset_0_0_0_1px_var(--color-danger)]" : "w-0 flex-1"}
    />
  );
}
