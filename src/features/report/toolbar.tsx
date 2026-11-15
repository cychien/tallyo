import { useActionQuery } from "@parlor/client/react";
import { PlusIcon, ArrowDown01Icon, Calendar03Icon, Cancel01Icon, Activity02Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useEffect, useState } from "react";

import { DIMENSIONS, type DimensionName, type Operator, OPERATORS } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Field, Input } from "../../components/ui/field.js";
import { Menu, MenuCheckItem, Popover, PopoverClose } from "../../components/ui/overlay.js";
import { Select } from "../../components/ui/select.js";
import { sourceText } from "../../components/ui/source-label.js";
import { locale, messages, t } from "../../i18n/index.js";
import { countryName } from "../../lib/countries.js";
import { cx } from "../../lib/cx.js";
import { formatMonthDay, formatNumber } from "../../lib/format.js";
import { ANY_LINK_VALUE, isLinkFilterDimension, useLinkLabels } from "../links/labels.js";
import { COMPARE_KEYS, COMPARE_LABELS, type CompareKey, type FilterSearch, RANGE_KEYS, RANGE_LABELS, type RangeKey, rangeOf, type ReportSearch } from "./search.js";

const m = messages({
  "zh-TW": {
    range: "期間",
    compare: "比較",
    vs: "對比",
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
  en: {
    range: "Period",
    compare: "Compare",
    vs: "Compare",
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

const TOOLBAR_BUTTON =
  "flex h-8 items-center gap-[7px] rounded-md bg-white pr-[9px] pl-2.5 text-13 whitespace-nowrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] outline-none hover:bg-sunk focus-visible:shadow-focus data-[popup-open]:shadow-focus [&>svg]:pixel-center";

/** 近 30 天 · 10月9日 – 11月7日. `resolved` is a result's `meta.range`, shown once known. */
export function RangePicker({ value, onChange, resolved }: { readonly value: RangeKey; readonly onChange: (range: RangeKey) => void; readonly resolved?: { readonly from: string; readonly to: string } | undefined }) {
  return (
    <Menu
      label={m("range")}
      width={200}
      triggerClassName={TOOLBAR_BUTTON}
      trigger={
        <>
          <Icon icon={Calendar03Icon} size={15} className="text-mute-2" />
          {RANGE_LABELS[value]}
          {resolved ? (
            <em className="hidden not-italic text-mute-2 @xl/main:inline">
              {resolved.from === resolved.to ? formatMonthDay(resolved.from) : `${formatMonthDay(resolved.from)} – ${formatMonthDay(resolved.to)}`}
            </em>
          ) : null}
          <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
        </>
      }
    >
      {RANGE_KEYS.map((key) => (
        <MenuCheckItem key={key} checked={key === value} onSelect={() => onChange(key)}>
          {RANGE_LABELS[key]}
        </MenuCheckItem>
      ))}
    </Menu>
  );
}

export function ComparePicker({ value, onChange }: { readonly value: CompareKey; readonly onChange: (compare: CompareKey) => void }) {
  return (
    <Menu
      label={m("compare")}
      width={170}
      triggerClassName={TOOLBAR_BUTTON}
      trigger={
        <>
          <Icon icon={Activity02Icon} size={15} className="text-mute-2" />
          {m("vs")}
          <em className="not-italic text-mute-2">{COMPARE_LABELS[value]}</em>
          <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
        </>
      }
    >
      {COMPARE_KEYS.map((key) => (
        <MenuCheckItem key={key} checked={key === value} onSelect={() => onChange(key)}>
          {COMPARE_LABELS[key]}
        </MenuCheckItem>
      ))}
    </Menu>
  );
}

export function dimensionLabel(dimension: FilterSearch["dimension"]): string {
  return typeof dimension === "string" ? t(`dimension.${dimension}`) : m("property", { name: dimension.property });
}

/** A filter value as people read it: a country by name, a source as "Google · Organic Search". */
export function filterValueText(dimension: FilterSearch["dimension"], value: string): string {
  if (dimension === "country") return countryName(value);
  if (dimension === "source") return sourceText(value);
  return value;
}

type LabelOf = (dimension: FilterSearch["dimension"], value: string) => string | undefined;

function valuesText(filter: FilterSearch, labelOf?: LabelOf): string {
  return filter.op === "regex" || filter.op === "contains"
    ? filter.values.join("、")
    : filter.values.map((value) => labelOf?.(filter.dimension, value) ?? filterValueText(filter.dimension, value)).join("、");
}

/** `is_not ['']` on a link dimension reads as what it keeps: 有對象, 有標籤, 來自追蹤連結. */
function anyValue(filter: FilterSearch): string | undefined {
  return isLinkFilterDimension(filter.dimension) && filter.op === "is_not" && filter.values.length === 1 && filter.values[0] === "" ? ANY_LINK_VALUE[filter.dimension] : undefined;
}

export function filterText(filter: FilterSearch, labelOf?: LabelOf): string {
  return anyValue(filter) ?? `${dimensionLabel(filter.dimension)} ${t(`op.${filter.op}`)} ${valuesText(filter, labelOf)}`;
}

/** The active filters as removable green chips. */
export function FilterChips({ filters, onChange, labelOf }: { readonly filters: readonly FilterSearch[]; readonly onChange: (filters: FilterSearch[]) => void; readonly labelOf?: LabelOf | undefined }) {
  return (
    <>
      {filters.map((filter, index) => (
        <span key={index} className="flex h-8 items-center gap-1.5 rounded-md bg-brand-soft pr-1.5 pl-2.5 text-13 text-brand-ink shadow-[inset_0_0_0_1px_var(--color-brand-line)]">
          {anyValue(filter) ? (
            <span>{anyValue(filter)}</span>
          ) : (
            <>
              <span>{dimensionLabel(filter.dimension)}</span>
              <em className="not-italic text-[#5e7a6e]">{t(`op.${filter.op}`)}</em>
              <span className="max-w-56 truncate">{valuesText(filter, labelOf)}</span>
            </>
          )}
          <button
            type="button"
            aria-label={m("removeFilter", { filter: filterText(filter, labelOf) })}
            onClick={() => onChange(filters.filter((_, i) => i !== index))}
            className="grid size-5 place-items-center rounded-sm text-[#5e7a6e] hover:bg-white/70 hover:text-brand-ink"
          >
            <Icon icon={Cancel01Icon} size={11} strokeWidth={2} />
          </button>
        </span>
      ))}
    </>
  );
}

const FILTER_DIMENSIONS = Object.keys(DIMENSIONS) as DimensionName[];

/** + 篩選: pick a dimension, an operator and values, with suggestions from the site's data. */
export function AddFilter({ siteId, range, onAdd }: { readonly siteId: string; readonly range: RangeKey; readonly onAdd: (filter: FilterSearch) => void }) {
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
            {m("anyTraffic", { what: locale === "zh-TW" ? ANY_LINK_VALUE[linkDimension] : ANY_LINK_VALUE[linkDimension].toLowerCase() })}
          </button>
        ) : null}
        {op !== "regex" && (suggestions.data?.length ?? 0) > 0 ? (
          <ul className="-mx-1 grid max-h-52 overflow-y-auto">
            {suggestions.data!.slice(0, 12).map((suggestion) => (
              <li key={suggestion.name}>
                <button type="button" onClick={() => submit(suggestion.name)} className="flex h-[30px] w-full items-center gap-2 rounded-[7px] px-2 text-left text-13 text-ink-2 hover:bg-well active:scale-none active:bg-well-2">
                  <span className="min-w-0 flex-1 truncate">{labelOf(dimension, suggestion.name) ?? (suggestion.name || m("blank"))}</span>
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

/**
 * The row under a page header: range, comparison, filters, then page-specific controls.
 * `onChange` patches the URL search.
 */
export function ReportToolbar({
  siteId,
  search,
  onChange,
  resolved,
  compare = true,
  end,
  className,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly onChange: (next: Partial<ReportSearch>) => void;
  readonly resolved?: { readonly from: string; readonly to: string } | undefined;
  readonly compare?: boolean;
  readonly end?: ReactNode;
  readonly className?: string | undefined;
}) {
  const labelOf = useLinkLabels(siteId, search.filters.some((filter) => isLinkFilterDimension(filter.dimension)));
  return (
    <div className={cx("grid gap-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <RangePicker value={search.range} onChange={(range) => onChange({ range })} resolved={resolved} />
        {compare ? <ComparePicker value={search.compare} onChange={(next) => onChange({ compare: next })} /> : null}
        <AddFilter siteId={siteId} range={search.range} onAdd={(filter) => onChange({ filters: [...search.filters, filter] })} />
        {end ? (
          <>
            {/* A spacer instead of ml-auto, so the end wraps to the start of its own line. */}
            <div aria-hidden className="-ml-2 grow" />
            <div className="flex flex-wrap items-center gap-2">{end}</div>
          </>
        ) : null}
      </div>
      {search.filters.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1">
          <FilterChips filters={search.filters} onChange={(filters) => onChange({ filters })} labelOf={labelOf} />
        </div>
      ) : null}
    </div>
  );
}
