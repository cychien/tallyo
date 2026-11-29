import { actionQueryOptions, useActionClient, useActionQuery } from "@parlor/client/react";
import { Layers01Icon, PlusIcon } from "@hugeicons/core-free-icons";
import { keepPreviousData, useQueries, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";

import type { LinkList } from "../../../actions/links.js";
import type { QueryInput, RankingResult } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Checkbox } from "../../components/ui/choice.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { Field, Input } from "../../components/ui/field.js";
import { Popover, PopoverClose } from "../../components/ui/overlay.js";
import { SearchInput } from "../../components/ui/search-input.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber } from "../../lib/format.js";
import { ConditionList } from "../experiments/condition-row.js";
import { type ConditionDraft, emptyCondition, fromFilters, toFilters } from "../experiments/model.js";
import { rangeOf, type ReportSearch } from "../report/search.js";
import { dimensionLabel } from "../report/toolbar.js";
import { useGroupText } from "./group-text.js";
import { type CompareGroup, groupOfValue, MAX_COMPARED, RANKED_DIMENSIONS, type RankedDimension, sameGroup, withoutDimension } from "./search.js";

const m = messages({
  "zh-TW": {
    add: "加入比較",
    full: "最多比較 {n} 組",
    search: "搜尋來源、渠道、UTM、短連結",
    dimensions: "維度",
    values: "{dimension} 的值 · 依訪客排序",
    matches: "符合「{text}」的 {dimension}",
    noValues: "這段期間沒有資料",
    noMatch: "沒有符合的值",
    comparing: "比較中",
    build: "組合多個條件",
    buildHint: "例如 utm_source 是 line 且 utm_medium 是 oa",
    cancel: "取消",
    addChecked: "加入 {n} 組",
    name: "名稱",
    optional: "選填",
    namePlaceholder: "例如 LINE 官方帳號",
    conditions: "條件（全部符合）",
    and: "且",
    missing: "每個條件都要填值",
    back: "返回",
    save: "儲存",
  },
  "zh-CN": {
    add: "加入对比",
    full: "最多对比 {n} 组",
    search: "搜索来源、渠道、UTM、短链接",
    dimensions: "维度",
    values: "{dimension} 的值 · 按访客排序",
    matches: "符合“{text}”的 {dimension}",
    noValues: "该时间段内没有数据",
    noMatch: "没有匹配的值",
    comparing: "对比中",
    build: "组合多个条件",
    buildHint: "例如 utm_source 是 wechat 且 utm_medium 是 mp",
    cancel: "取消",
    addChecked: "加入 {n} 组",
    name: "名称",
    optional: "选填",
    namePlaceholder: "例如微信公众号",
    conditions: "条件（需全部满足）",
    and: "且",
    missing: "每个条件都需要填写值",
    back: "返回",
    save: "保存",
  },
  en: {
    add: "Compare",
    full: "Compare up to {n} groups",
    search: "Search sources, channels, UTM, short links",
    dimensions: "Dimensions",
    values: "Values of {dimension} · by visitors",
    matches: "{dimension} matching “{text}”",
    noValues: "No data for this period",
    noMatch: "No values match",
    comparing: "Comparing",
    build: "Combine conditions",
    buildHint: "e.g. utm_source is newsletter and utm_medium is email",
    cancel: "Cancel",
    addChecked: { one: "Add {n} group", other: "Add {n} groups" },
    name: "Name",
    optional: "Optional",
    namePlaceholder: "e.g. Weekly newsletter",
    conditions: "Conditions (all must match)",
    and: "and",
    missing: "Fill in a value for every condition",
    back: "Back",
    save: "Save",
  },
});

const PICK_LIMIT = 200;

/** A dimension's values the site's links name, which may not have had a visit yet. */
function linkedValues(list: LinkList | undefined, dimension: RankedDimension): readonly string[] {
  if (!list) return [];
  switch (dimension) {
    case "link":
      return list.links.flatMap((link) => (link.code !== null && link.archivedAt === null ? [link.id as string] : []));
    case "link_tag":
      return list.tags;
    case "utm_source":
      return list.utmValues.source;
    case "utm_medium":
      return list.utmValues.medium;
    case "campaign":
      return list.utmValues.campaign;
    case "utm_content":
      return list.utmValues.content;
    case "utm_term":
      return list.utmValues.term;
    default:
      return [];
  }
}

interface Option {
  readonly value: string;
  readonly visitors: number;
}

interface Picked {
  readonly dimension: RankedDimension;
  readonly value: string;
}

/** 加入比較: a value of any dimension, picked or searched across all of them, or conditions combined into one group. */
export function AddGroupButton({
  siteId,
  search,
  groups,
  onAdd,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly groups: readonly CompareGroup[];
  readonly onAdd: (added: readonly CompareGroup[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [building, setBuilding] = useState(false);
  const full = groups.length >= MAX_COMPARED;
  const add = (added: readonly CompareGroup[]) => {
    onAdd(added);
    setOpen(false);
  };
  if (full) {
    return (
      <span title={m("full", { n: MAX_COMPARED })} className={cx(ADD_TRIGGER, "cursor-not-allowed opacity-50")}>
        <Icon icon={PlusIcon} size={13} />
        {m("add")}
      </span>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setBuilding(false);
      }}
      label={m("add")}
      bare
      triggerClassName={ADD_TRIGGER}
      trigger={
        <>
          <Icon icon={PlusIcon} size={13} />
          {m("add")}
        </>
      }
    >
      {building ? (
        <GroupBuilder siteId={siteId} submitLabel={m("add")} onSubmit={(group) => add([group])} onBack={() => setBuilding(false)} />
      ) : (
        <GroupPicker siteId={siteId} search={search} groups={groups} onAdd={add} onBuild={() => setBuilding(true)} />
      )}
    </Popover>
  );
}

const ADD_TRIGGER =
  "flex h-[26px] items-center gap-1.5 rounded-[7px] bg-brand-tint px-2.5 text-12.5 font-medium text-brand shadow-[inset_0_0_0_1px_var(--color-brand-line)] outline-none hover:brightness-[0.98] focus-visible:shadow-focus data-[popup-open]:shadow-focus";

function useRankings(siteId: string, search: ReportSearch, wanted: (dimension: RankedDimension) => boolean) {
  const client = useActionClient();
  const queryClient = useQueryClient();
  const queries = useQueries({
    queries: RANKED_DIMENSIONS.map((dimension) => {
      const input: QueryInput = {
        siteId,
        range: rangeOf(search.range),
        filters: withoutDimension(search.filters, dimension),
        attribution: search.attribution,
        report: { kind: "ranking", dimension, metrics: ["visitors"], sort: "visitors", order: "desc", limit: PICK_LIMIT },
      };
      return { ...actionQueryOptions({ client, queryClient }, "query", input), enabled: wanted(dimension), placeholderData: keepPreviousData };
    }),
  });
  return new Map(RANKED_DIMENSIONS.map((dimension, index) => [dimension, queries[index]!.data as RankingResult | undefined]));
}

function GroupPicker({
  siteId,
  search,
  groups,
  onAdd,
  onBuild,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly groups: readonly CompareGroup[];
  readonly onAdd: (added: readonly CompareGroup[]) => void;
  readonly onBuild: () => void;
}) {
  const { valueText } = useGroupText(siteId);
  const [text, setText] = useState("");
  const [chosen, setChosen] = useState<RankedDimension>("source");
  const [picked, setPicked] = useState<readonly Picked[]>([]);
  const needle = text.trim().toLowerCase();
  const rankings = useRankings(siteId, search, (dimension) => dimension === chosen || needle !== "");
  const links = useActionQuery("listLinks", { siteId });
  const valuesOf = (dimension: RankedDimension): readonly Option[] | undefined => {
    const ranking = rankings.get(dimension);
    if (!ranking) return undefined;
    const ranked: Option[] = ranking.rows.map((row) => ({ value: row.value, visitors: row.values.visitors ?? 0 }));
    const unvisited = ranking.truncated ? [] : linkedValues(links.data, dimension).filter((value) => !ranked.some((option) => option.value === value));
    return [...ranked, ...unvisited.map((value) => ({ value, visitors: 0 }))].filter(
      (option) => needle === "" || option.value.toLowerCase().includes(needle) || valueText(dimension, option.value).toLowerCase().includes(needle),
    );
  };
  const chosenValues = valuesOf(chosen);
  const dimension = needle !== "" && chosenValues?.length === 0 ? (RANKED_DIMENSIONS.find((candidate) => (valuesOf(candidate)?.length ?? 0) > 0) ?? chosen) : chosen;
  const values = valuesOf(dimension);
  const room = MAX_COMPARED - groups.length;
  const comparing = (value: string) => groups.some((group) => sameGroup(group, groupOfValue(dimension, value)));
  const isPicked = (value: string) => picked.some((item) => item.dimension === dimension && item.value === value);
  const toggle = (value: string, checked: boolean) =>
    setPicked((current) => (checked ? [...current, { dimension, value }] : current.filter((item) => !(item.dimension === dimension && item.value === value))));

  return (
    <div className="w-[600px] max-w-[calc(100vw-32px)]">
      <div className="border-b border-line-2 p-2.5">
        <SearchInput value={text} onChange={setText} placeholder={m("search")} label={m("search")} className="w-full" />
      </div>
      <div className="grid grid-cols-[176px_1fr]">
        <div role="listbox" aria-label={m("dimensions")} className="grid content-start gap-px border-r border-line-2 p-1.5">
          {RANKED_DIMENSIONS.map((candidate) => {
            const matches = needle === "" ? null : valuesOf(candidate)?.length;
            return (
              <button
                key={candidate}
                type="button"
                role="option"
                aria-selected={candidate === dimension}
                onClick={() => setChosen(candidate)}
                className={cx(
                  "flex h-[30px] items-center gap-2 rounded-[7px] px-2 text-left text-13 text-ink-2 outline-none hover:bg-well focus-visible:bg-well",
                  candidate === dimension && "bg-well font-medium text-ink",
                  matches === 0 && "text-faint",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{dimensionLabel(candidate)}</span>
                {needle === "" ? null : <span className="text-11.5 text-faint tabular-nums">{matches === undefined ? "…" : formatNumber(matches)}</span>}
              </button>
            );
          })}
        </div>
        <div className="grid min-w-0 content-start p-1.5">
          <p className="truncate px-2 pt-1 pb-1.5 text-11.5 font-medium text-faint">
            {needle === "" ? m("values", { dimension: dimensionLabel(dimension) }) : m("matches", { dimension: dimensionLabel(dimension), text: text.trim() })}
          </p>
          <div className="grid max-h-[300px] content-start overflow-y-auto">
            {values === undefined ? (
              <div className="grid gap-1.5 px-2 py-1">
                {Array.from({ length: 6 }, (_, index) => (
                  <Skeleton key={index} className="h-6" />
                ))}
              </div>
            ) : values.length === 0 ? (
              <p className="px-2 py-8 text-center text-12.5 text-mute-2">{needle === "" ? m("noValues") : m("noMatch")}</p>
            ) : (
              values.map((row) => {
                const already = comparing(row.value);
                const checked = already || isPicked(row.value);
                return (
                  <label
                    key={row.value}
                    className={cx(
                      "flex min-h-[34px] cursor-pointer items-center gap-2.5 rounded-[7px] px-2 text-13 text-ink hover:bg-well",
                      (already || (!checked && picked.length >= room)) && "cursor-default text-mute-2 hover:bg-transparent",
                    )}
                  >
                    <Checkbox checked={checked} disabled={already || (!checked && picked.length >= room)} onChange={(next) => toggle(row.value, next)} />
                    <span className="min-w-0 flex-1 truncate">{valueText(dimension, row.value)}</span>
                    {already ? <span className="text-11.5 text-faint">{m("comparing")}</span> : null}
                    <span className="text-12 text-mute-2 tabular-nums">{formatNumber(row.visitors)}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2.5 border-t border-line-2 py-2.5 pr-2.5 pl-3.5">
        <button type="button" onClick={onBuild} className="flex h-7 items-center gap-1.5 rounded-md text-13 font-medium text-brand outline-none hover:underline focus-visible:shadow-focus">
          <Icon icon={Layers01Icon} size={14} />
          {m("build")}
        </button>
        <span className="hidden min-w-0 truncate text-12 text-faint sm:inline">{m("buildHint")}</span>
        <span className="ml-auto flex shrink-0 gap-2">
          <PopoverClose render={<Button variant="ghost" />}>{m("cancel")}</PopoverClose>
          <Button variant="primary" disabled={picked.length === 0} onClick={() => onAdd(picked.map((item) => groupOfValue(item.dimension, item.value)))}>
            {picked.length === 0 ? m("add") : m("addChecked", { n: picked.length })}
          </Button>
        </span>
      </div>
    </div>
  );
}

/** A group made of conditions on any dimension, all of which a visit must match, under an optional name. */
export function GroupBuilder({
  siteId,
  initial,
  submitLabel,
  onSubmit,
  onBack,
}: {
  readonly siteId: string;
  readonly initial?: CompareGroup | undefined;
  readonly submitLabel: string;
  readonly onSubmit: (group: CompareGroup) => void;
  readonly onBack?: (() => void) | undefined;
}) {
  const nameId = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [conditions, setConditions] = useState<readonly ConditionDraft[]>(() => (initial ? fromFilters(initial.filters) : [emptyCondition("utm_source")]));
  const [submitted, setSubmitted] = useState(false);
  const incomplete = conditions.length === 0 || conditions.some((condition) => !condition.saved && condition.value.trim() === "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (incomplete) return;
    const trimmed = name.trim();
    onSubmit({ ...(trimmed ? { name: trimmed } : {}), filters: toFilters(conditions) });
  };
  return (
    <form onSubmit={submit} className="grid w-[540px] max-w-[calc(100vw-32px)] gap-4 p-4">
      <Field label={m("name")} optional={m("optional")} htmlFor={nameId}>
        <Input id={nameId} value={name} onChange={(event) => setName(event.target.value)} placeholder={m("namePlaceholder")} maxLength={80} />
      </Field>
      <Field label={m("conditions")} error={submitted && incomplete ? m("missing") : undefined}>
        <ConditionList siteId={siteId} conditions={conditions} onChange={setConditions} invalid={submitted} joiner={m("and")} />
      </Field>
      <div className="-mx-4 -mb-4 flex justify-end gap-2 border-t border-line-2 px-4 py-2.5">
        {onBack ? (
          <Button variant="ghost" onClick={onBack} className="mr-auto">
            {m("back")}
          </Button>
        ) : null}
        <PopoverClose render={<Button variant="ghost" />}>{m("cancel")}</PopoverClose>
        <Button type="submit" variant="primary">
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export const BUILDER_SAVE = m("save");
