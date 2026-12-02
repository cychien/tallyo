import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { PlusIcon, ArrowDown01Icon, Calendar03Icon, Cancel01Icon, CheckIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";

import { DIMENSIONS, type DimensionName, type Operator, OPERATORS } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { IN_DEMO } from "../../demo.js";
import { Button } from "../../components/ui/button.js";
import { Field, Input } from "../../components/ui/field.js";
import { Calendar } from "../../components/ui/calendar.js";
import { Popover, PopoverClose } from "../../components/ui/overlay.js";
import { Select } from "../../components/ui/select.js";
import { sourceText } from "../../components/ui/source-label.js";
import { chinese, messages, t } from "../../i18n/index.js";
import { clientValueText, isClientDimension } from "../../lib/clients.js";
import { countryName } from "../../lib/countries.js";
import { cx } from "../../lib/cx.js";
import { formatMonthDay, formatNumber } from "../../lib/format.js";
import { keptRange } from "../../shell/preferences.js";
import { ANY_LINK_VALUE, isLinkFilterDimension, useLinkLabels } from "../links/labels.js";
import { customDates, customRange, type FilterSearch, RANGE_KEYS, RANGE_LABELS, type RangeKey, rangeLabel, rangeOf, type RangeValue, type ReportSearch } from "./search.js";

const m = messages({
  "zh-TW": {
    range: "期間",
    custom: "自訂",
    pickDates: "選擇開始和結束日期",
    limited: "{plan} 方案可查看最近 {months} 個月的資料。",
    seeAll: "升級看完整歷史",
    apply: "套用",
    property: "屬性 {name}",
    removeFilter: "移除篩選 {filter}",
    addFilter: "新增篩選",
    filter: "篩選",
    dimension: "維度",
    op: "條件",
    regexPlaceholder: "例如 ^/products/",
    valuePlaceholder: "輸入或選擇一個值",
    anyTraffic: "{what}的流量",
    blank: "(空白)",
    cancel: "取消",
    add: "加入篩選",
  },
  "zh-CN": {
    range: "期间",
    custom: "自定义",
    pickDates: "选择开始和结束日期",
    limited: "{plan} 方案可查看最近 {months} 个月的数据。",
    seeAll: "升级查看完整历史",
    apply: "应用",
    property: "属性 {name}",
    removeFilter: "移除筛选 {filter}",
    addFilter: "添加筛选",
    filter: "筛选",
    dimension: "维度",
    op: "条件",
    regexPlaceholder: "例如 ^/products/",
    valuePlaceholder: "输入或选择一个值",
    anyTraffic: "{what}的流量",
    blank: "（空白）",
    cancel: "取消",
    add: "加入筛选",
  },
  en: {
    range: "Period",
    custom: "Custom",
    pickDates: "Pick a start and an end date",
    limited: { one: "The {plan} plan shows the last {months} month of data.", other: "The {plan} plan shows the last {months} months of data." },
    seeAll: "Upgrade for full history",
    apply: "Apply",
    property: "Property {name}",
    removeFilter: "Remove filter {filter}",
    addFilter: "Add filter",
    filter: "Filter",
    dimension: "Dimension",
    op: "Condition",
    regexPlaceholder: "e.g. ^/products/",
    valuePlaceholder: "Type or pick a value",
    anyTraffic: "Traffic {what}",
    blank: "(blank)",
    cancel: "Cancel",
    add: "Add filter",
  },
});

/** The days a preset reaches back at most; the ones without a number follow whatever the plan shows. */
const RANGE_DAYS: Partial<Record<(typeof RANGE_KEYS)[number], number>> = { "7d": 7, "30d": 30, "90d": 90, last_month: 62, "12mo": 366 };

const TOOLBAR_BUTTON =
  "flex h-8 items-center gap-[7px] rounded-md bg-white pr-[9px] pl-2.5 text-13 whitespace-nowrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] outline-none hover:bg-sunk focus-visible:shadow-focus data-[popup-open]:shadow-focus [&>svg]:pixel-center";

/** 近 30 天 · 10月9日 – 11月7日, or picked dates. `resolved` is a result's `meta.range`, shown once known. */
export function RangePicker({ value, onChange, resolved }: { readonly value: RangeValue; readonly onChange: (range: RangeValue) => void; readonly resolved?: { readonly from: string; readonly to: string } | undefined }) {
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const picked = customDates(value);
  const plan = useActionQuery("getBilling", {}).data?.plan;
  const shownDays = plan?.historyDays ?? null;
  const keys = shownDays === null ? RANGE_KEYS : RANGE_KEYS.filter((key) => key === value || (RANGE_DAYS[key] ?? 0) <= shownDays);
  const choose = (range: RangeValue) => {
    onChange(range);
    setOpen(false);
  };
  return (
    <Popover
      label={m("range")}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setPicking(next && picked !== null);
      }}
      triggerClassName={TOOLBAR_BUTTON}
      bare
      trigger={
        <>
          <Icon icon={Calendar03Icon} size={15} className="text-mute-2" />
          {picked ? rangeLabel(value) : RANGE_LABELS[value as keyof typeof RANGE_LABELS]}
          {resolved && !picked ? (
            <em className="hidden not-italic text-mute-2 @xl/main:inline">
              {resolved.from === resolved.to ? formatMonthDay(resolved.from) : `${formatMonthDay(resolved.from)} – ${formatMonthDay(resolved.to)}`}
            </em>
          ) : null}
          <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
        </>
      }
    >
      <div className="flex">
        <div role="listbox" aria-label={m("range")} className={cx("grid w-full shrink-0 content-start p-1.5 sm:w-[200px]", picking && "max-sm:hidden")}>
          {keys.map((key) => (
            <RangeOption key={key} selected={key === value && !picking} onSelect={() => choose(key)}>
              {RANGE_LABELS[key]}
            </RangeOption>
          ))}
          <div className="mx-0.5 my-[5px] h-px bg-line-2" />
          <RangeOption selected={picking} onSelect={() => setPicking(true)}>
            {m("custom")}
          </RangeOption>
          {plan && shownDays !== null ? (
            <p className="mx-0.5 mt-[5px] border-t border-line-2 px-2 pt-2.5 pb-1.5 text-12 leading-[18px] text-mute-2">
              {m("limited", { plan: plan.label, months: Math.round(shownDays / 30.4), count: Math.round(shownDays / 30.4) })}{" "}
              <Link to="/settings/billing" hash="plans" className="font-medium whitespace-nowrap text-brand underline-offset-2 hover:underline">
                {m("seeAll")}
              </Link>
            </p>
          ) : null}
        </div>
        {picking ? <CustomRangePane initial={picked} shownDays={shownDays} onApply={choose} onCancel={() => setPicking(false)} /> : null}
      </div>
    </Popover>
  );
}

function RangeOption({ selected, onSelect, children }: { readonly selected: boolean; readonly onSelect: () => void; readonly children: ReactNode }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className={cx(
        "flex min-h-[30px] w-full items-center gap-[9px] rounded-[7px] px-2 text-left text-13 text-ink-2 outline-none select-none hover:bg-well focus-visible:bg-well",
        selected && "font-medium text-ink",
      )}
    >
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {selected ? <Icon icon={CheckIcon} size={13} className="text-brand" /> : null}
    </button>
  );
}

function toDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

function toDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Two months to drag or click a range across, applied as picked dates. */
function CustomRangePane({
  initial,
  shownDays,
  onApply,
  onCancel,
}: {
  readonly initial: { readonly from: string; readonly to: string } | null;
  /** How far back the plan shows, in days ending today; null is everything. */
  readonly shownDays: number | null;
  readonly onApply: (range: RangeValue) => void;
  readonly onCancel: () => void;
}) {
  const [draft, setDraft] = useState<{ from: Date | undefined; to?: Date | undefined } | undefined>(initial ? { from: toDate(initial.from), to: toDate(initial.to) } : undefined);
  const today = new Date();
  const end = draft?.to ?? draft?.from;
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const earliest = shownDays === null ? undefined : new Date(today.getFullYear(), today.getMonth(), today.getDate() - (shownDays - 1));
  return (
    <div className="grid min-w-0 flex-1 gap-3 p-3 max-sm:px-0 sm:border-l sm:border-line-2">
      <Calendar
        className="max-sm:mx-auto max-sm:[--cell-size:--spacing(11)]"
        classNames={{
          month: "relative first-of-type:before:hidden before:absolute max-sm:before:inset-x-2 max-sm:before:h-px max-sm:before:-top-2 sm:before:inset-y-2 sm:before:w-px before:bg-line-2 sm:before:-left-4",
          months: "gap-8",
        }}
        mode="range"
        numberOfMonths={2}
        pagedNavigation
        showOutsideDays={false}
        defaultMonth={draft?.from ? new Date(Math.min(draft.from.getTime(), lastMonth.getTime())) : lastMonth}
        startMonth={earliest}
        endMonth={today}
        disabled={earliest ? [{ after: today }, { before: earliest }] : { after: today }}
        selected={draft}
        onSelect={setDraft}
      />
      <div className="flex items-center gap-2 border-t border-line-2 pt-3">
        <span className="min-w-0 flex-1 truncate text-12.5 text-mute">
          {draft?.from && end ? rangeLabel(customRange(toDateString(draft.from), toDateString(end))) : m("pickDates")}
        </span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          {m("cancel")}
        </Button>
        <Button variant="primary" size="sm" disabled={!draft?.from} onClick={() => draft?.from && onApply(customRange(toDateString(draft.from), toDateString(end ?? draft.from)))}>
          {m("apply")}
        </Button>
      </div>
    </div>
  );
}

export function dimensionLabel(dimension: FilterSearch["dimension"]): string {
  return typeof dimension === "string" ? t(`dimension.${dimension}`) : m("property", { name: dimension.property });
}

/** A filter value as people read it: a country by name, a source as "Google · Organic Search", a device class in the app's language. */
export function filterValueText(dimension: FilterSearch["dimension"], value: string): string {
  if (dimension === "country") return countryName(value);
  if (dimension === "source") return sourceText(value);
  if (isClientDimension(dimension)) return clientValueText(dimension, value);
  return value;
}

type LabelOf = (dimension: FilterSearch["dimension"], value: string) => string | undefined;

function valuesText(filter: FilterSearch, labelOf?: LabelOf): string {
  return filter.op === "regex" || filter.op === "contains"
    ? filter.values.join("、")
    : filter.values.map((value) => labelOf?.(filter.dimension, value) ?? filterValueText(filter.dimension, value)).join("、");
}

/** `is_not ['']` on a link dimension reads as what it keeps: 有標籤, 來自短連結. */
function anyValue(filter: FilterSearch): string | undefined {
  return isLinkFilterDimension(filter.dimension) && filter.op === "is_not" && filter.values.length === 1 && filter.values[0] === "" ? ANY_LINK_VALUE[filter.dimension] : undefined;
}

export function filterText(filter: FilterSearch, labelOf?: LabelOf): string {
  return anyValue(filter) ?? `${dimensionLabel(filter.dimension)} ${t(`op.${filter.op}`)} ${valuesText(filter, labelOf)}`;
}

/** A green chip for something narrowing the page, with an × that takes it away. */
export function RemovableChip({ children, removeLabel, onRemove }: { readonly children: ReactNode; readonly removeLabel: string; readonly onRemove: () => void }) {
  return (
    <span className="flex h-8 min-w-0 items-center gap-1.5 rounded-md bg-brand-soft pr-1.5 pl-2.5 text-13 text-brand-ink shadow-[inset_0_0_0_1px_var(--color-brand-line)]">
      {children}
      <button type="button" aria-label={removeLabel} onClick={onRemove} className="grid size-5 shrink-0 place-items-center rounded-sm text-[#5e7a6e] hover:bg-white/70 hover:text-brand-ink">
        <Icon icon={Cancel01Icon} size={11} strokeWidth={2} />
      </button>
    </span>
  );
}

/** The active filters as removable green chips. */
export function FilterChips({ filters, onChange, labelOf }: { readonly filters: readonly FilterSearch[]; readonly onChange: (filters: FilterSearch[]) => void; readonly labelOf?: LabelOf | undefined }) {
  return (
    <>
      {filters.map((filter, index) => (
        <RemovableChip key={index} removeLabel={m("removeFilter", { filter: filterText(filter, labelOf) })} onRemove={() => onChange(filters.filter((_, i) => i !== index))}>
          {anyValue(filter) ? (
            <span>{anyValue(filter)}</span>
          ) : (
            <>
              <span>{dimensionLabel(filter.dimension)}</span>
              <em className="not-italic text-[#5e7a6e]">{t(`op.${filter.op}`)}</em>
              <span className="max-w-56 truncate">{valuesText(filter, labelOf)}</span>
            </>
          )}
        </RemovableChip>
      ))}
    </>
  );
}

const FILTER_DIMENSIONS = Object.keys(DIMENSIONS) as DimensionName[];

/** + 篩選: pick a dimension, an operator and values, with suggestions from the site's data. */
export function AddFilter({ siteId, range, onAdd }: { readonly siteId: string; readonly range: RangeValue; readonly onAdd: (filter: FilterSearch) => void }) {
  const [open, setOpen] = useState(false);
  const [dimension, setDimension] = useState<DimensionName>("source");
  const [op, setOp] = useState<Operator>("is");
  const [value, setValue] = useState("");
  const [prefix, setPrefix] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setPrefix(value), 200);
    return () => clearTimeout(timer);
  }, [value]);
  const suggestions = useActionQuery("suggestValues", { siteId, dimension, range: rangeOf(range), prefix }, { enabled: open && op !== "regex" });
  const linkDimension = isLinkFilterDimension(dimension) ? dimension : undefined;
  const labelOf = useLinkLabels(siteId, open && linkDimension !== undefined);
  const submit = (picked: string) => {
    const trimmed = picked.trim();
    if (!trimmed) return;
    onAdd({ dimension, op, values: [trimmed] });
    setValue("");
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label={m("addFilter")}
      className="w-[320px]"
      triggerClassName="flex h-8 items-center gap-1.5 rounded-md border border-dashed border-line-4 px-2.5 text-13 text-mute outline-none hover:border-mute-2 hover:bg-sunk hover:text-ink focus-visible:shadow-focus data-[popup-open]:border-solid data-[popup-open]:bg-white"
      trigger={
        <>
          <Icon icon={PlusIcon} size={14} />
          {m("filter")}
        </>
      }
    >
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(value);
        }}
      >
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Select
            label={m("dimension")}
            value={dimension}
            onChange={(next) => {
              setDimension(next);
              setValue("");
            }}
            options={FILTER_DIMENSIONS.map((name) => ({ value: name, label: t(`dimension.${name}`) }))}
          />
          <Select label={m("op")} value={op} onChange={setOp} options={OPERATORS.map((name) => ({ value: name, label: t(`op.${name}`) }))} />
        </div>
        <Field>
          <Input autoFocus value={value} onChange={(event) => setValue(event.target.value)} placeholder={op === "regex" ? m("regexPlaceholder") : m("valuePlaceholder")} />
        </Field>
        {linkDimension && op === "is" ? (
          <button
            type="button"
            onClick={() => {
              onAdd({ dimension: linkDimension, op: "is_not", values: [""] });
              setOpen(false);
            }}
            className="-mx-1 flex h-[30px] items-center gap-2 rounded-[7px] px-2 text-left text-13 font-medium text-brand-ink hover:bg-well"
          >
            {m("anyTraffic", { what: chinese ? ANY_LINK_VALUE[linkDimension] : ANY_LINK_VALUE[linkDimension].toLowerCase() })}
          </button>
        ) : null}
        {op !== "regex" && (suggestions.data?.length ?? 0) > 0 ? (
          <ul className="-mx-1 grid max-h-52 overflow-y-auto">
            {suggestions.data!.slice(0, 12).map((suggestion) => (
              <li key={suggestion.name}>
                <button type="button" onClick={() => submit(suggestion.name)} className="flex h-[30px] w-full items-center gap-2 rounded-[7px] px-2 text-left text-13 text-ink-2 hover:bg-well active:scale-none active:bg-well-2">
                  <span className="min-w-0 flex-1 truncate">{labelOf(dimension, suggestion.name) ?? (suggestion.name ? filterValueText(dimension, suggestion.name) : m("blank"))}</span>
                  <span className="text-12 text-faint">{formatNumber(suggestion.events)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex justify-end gap-1">
          <PopoverClose render={<Button variant="ghost" />}>{m("cancel")}</PopoverClose>
          <Button type="submit" variant="primary" disabled={!value.trim()}>
            {m("add")}
          </Button>
        </div>
      </form>
    </Popover>
  );
}

/** A named range picked here becomes the one site pages open on, on every device; picked dates stay with the page. */
function useKeepRange(): (range: RangeValue) => void {
  const keep = useActionMutation("setDefaultRange");
  const kept = useActionQuery("getProfile", {}).data?.range;
  return (range) => {
    if (IN_DEMO || customDates(range) || range === kept) return;
    keptRange.set(range);
    keep.mutate({ range: range as RangeKey });
  };
}

/**
 * The row under a page header: range, filters, then page-specific controls.
 * `onChange` patches the URL search.
 */
export function ReportToolbar({
  siteId,
  search,
  onChange,
  resolved,
  afterRange,
  end,
  chips,
  className,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly onChange: (next: Partial<ReportSearch>) => void;
  readonly resolved?: { readonly from: string; readonly to: string } | undefined;
  /** A page's own control between the range and the filter button. */
  readonly afterRange?: ReactNode;
  readonly end?: ReactNode;
  /** A page's own removable chips, before the filters'. */
  readonly chips?: ReactNode;
  readonly className?: string | undefined;
}) {
  const labelOf = useLinkLabels(siteId, search.filters.some((filter) => isLinkFilterDimension(filter.dimension)));
  const keepRange = useKeepRange();
  return (
    <div className={cx("grid gap-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <RangePicker
          value={search.range}
          onChange={(range) => {
            onChange({ range });
            keepRange(range);
          }}
          resolved={resolved}
        />
        {afterRange}
        <AddFilter siteId={siteId} range={search.range} onAdd={(filter) => onChange({ filters: [...search.filters, filter] })} />
        {end ? (
          <>
            {/* A spacer instead of ml-auto, so the end wraps to the start of its own line. */}
            <div aria-hidden className="-ml-2 grow" />
            <div className="flex flex-wrap items-center gap-2">{end}</div>
          </>
        ) : null}
      </div>
      {chips || search.filters.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          {chips}
          <FilterChips filters={search.filters} onChange={(filters) => onChange({ filters })} labelOf={labelOf} />
        </div>
      ) : null}
    </div>
  );
}
