import { Alert02Icon, ArrowDown01Icon, GridViewIcon, Search01Icon } from "@hugeicons/core-free-icons";

import type { MetricKey } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/choice.js";
import { Delta, EmptyState, ShareBar, Skeleton } from "../../components/ui/feedback.js";
import { Menu, MenuCheckboxItem, MenuLabel } from "../../components/ui/overlay.js";
import { Pagination } from "../../components/ui/pagination.js";
import { SourceLabel } from "../../components/ui/source-label.js";
import { Rank, SortTh, Table, Td, Th } from "../../components/ui/table.js";
import { locale, messages } from "../../i18n/index.js";
import { channelColor, parseSource } from "../../lib/channels.js";
import { cx } from "../../lib/cx.js";
import { formatNumber, formatPercent } from "../../lib/format.js";
import { changeKind, formatMetric, isRate, type MetricLabelContext } from "../report/metrics.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { settling } from "../report/settling.js";
import { COLUMN_ORDER, type ColumnKey, columnLabel, FEW_VISITORS, type GoalColumn, MAX_COMPARED_SOURCES, PAGE_SIZE, RANKING_LIMIT, type SortKey, type SourceRow } from "./model.js";

const m = messages({
  "zh-TW": {
    few: "樣本少",
    fewHint: "訪客少於 {n} 位，比率容易大幅波動",
    title: "來源排行",
    noun: "來源",
    checkUpTo: "勾選最多 {n} 個比較趨勢",
    hideFew: "隱藏樣本少的{noun}",
    columns: "欄位",
    shownColumns: "顯示的欄位",
    goals: "目標",
    failed: "排行暫時載不出來",
    failedBody: "稍後重新整理看看；問題持續的話，請聯絡我們。",
    allFew: "所有{noun}的樣本都太少",
    showAll: "顯示全部 {n} 個{noun}",
    allFewBody: "每個{noun}的訪客都少於 {n} 位。",
    noData: "這段期間沒有{noun}資料",
    compare: "比較",
    stopComparing: "不再比較這個{noun}",
    compareFull: "最多比較 {n} 個{noun}",
    compareThis: "比較這個{noun}的趨勢",
    summary: "第 {first}–{last} 個，共 {total} 個{noun}",
    truncated: "(只列出{metric}前 {n} 名)",
    hidden: "，隱藏 {n} 個樣本少的來源",
  },
  en: {
    few: "Few visits",
    fewHint: "Fewer than {n} visitors, so the rate can swing widely",
    title: "Top sources",
    noun: "sources",
    checkUpTo: "Check up to {n} to compare trends",
    hideFew: "Hide {noun} with few visits",
    columns: "Columns",
    shownColumns: "Shown columns",
    goals: "Goals",
    failed: "The ranking couldn't load right now",
    failedBody: "Try reloading in a bit; if it keeps happening, please contact us.",
    allFew: "All {noun} have too few visits",
    showAll: "Show all {n} {noun}",
    allFewBody: "Every one of these {noun} has fewer than {n} visitors.",
    noData: "No {noun} data for this period",
    compare: "Compare",
    stopComparing: "Stop comparing",
    compareFull: "Compare up to {n}",
    compareThis: "Compare the trend",
    summary: "{first}–{last} of {total} {noun}",
    truncated: " (top {n} by {metric} only)",
    hidden: ", {n} with few visits hidden",
  },
});

function FewTag() {
  return <small className="rounded-[4px] bg-well px-[5px] py-px text-10.5 text-mute-2">{m("few")}</small>;
}

function RateValue({ text, few }: { readonly text: string; readonly few: boolean }) {
  return (
    <span className={cx("inline-flex items-baseline gap-1.5", few && "text-mute-2")} title={few ? m("fewHint", { n: FEW_VISITORS }) : undefined}>
      {text}
      {few ? <FewTag /> : null}
    </span>
  );
}

export function SourceRankingCard({
  rows,
  loading,
  stale,
  failed,
  truncated,
  metric,
  metricName,
  currency,
  columns,
  pickedColumns,
  onPickColumns,
  sort,
  order,
  onSort,
  compared,
  ambiguous,
  onToggle,
  hideFew,
  onHideFew,
  hiddenCount,
  page,
  onPage,
  onSave,
  goalColumns = [],
  labels,
  title = m("title"),
  noun: nounLabel = m("noun"),
  labelOf,
}: {
  readonly rows: readonly SourceRow[];
  readonly loading: boolean;
  /** Earlier rows shown while the ones asked for load. */
  readonly stale: boolean;
  readonly failed: boolean;
  readonly truncated: boolean;
  readonly metric: MetricKey;
  readonly metricName: string;
  readonly currency: string;
  readonly columns: readonly ColumnKey[];
  readonly pickedColumns: readonly ColumnKey[];
  readonly onPickColumns: (columns: readonly ColumnKey[]) => void;
  readonly sort: SortKey;
  readonly order: "asc" | "desc";
  readonly onSort: (sort: SortKey) => void;
  readonly compared: ReadonlyMap<string, string>;
  readonly ambiguous: ReadonlySet<string>;
  readonly onToggle: (source: string, checked: boolean) => void;
  readonly hideFew: boolean;
  readonly onHideFew: (hide: boolean) => void;
  readonly hiddenCount: number;
  readonly page: number;
  readonly onPage: (page: number) => void;
  readonly onSave: (() => void) | undefined;
  /** The site's goals, each a column to pick. */
  readonly goalColumns?: readonly GoalColumn[];
  readonly labels?: MetricLabelContext | undefined;
  readonly title?: string;
  /** What one row is, in 共 N 個…: 來源, 追蹤連結, 對象, 標籤. */
  readonly noun?: string;
  /** A row's name when its value is not a source (a link's, an owner's). */
  readonly labelOf?: ((value: string) => string) | undefined;
}) {
  const noun = locale === "zh-TW" ? nounLabel : nounLabel.toLowerCase();
  // Chinese sentences set a Latin noun such as utm_source apart with spaces.
  const phrase = locale === "zh-TW" && /^[A-Za-z]/.test(noun) ? ` ${noun} ` : noun;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const full = compared.size >= MAX_COMPARED_SOURCES;
  const after = columns.filter((column) => column !== "visitors");
  const sortHeader = (key: SortKey, label: string) => (
    <SortTh key={key} active={sort === key} order={order} onSort={() => onSort(key)}>
      {label}
    </SortTh>
  );
  const cell = (row: SourceRow, column: ColumnKey) => {
    if (column === "change") {
      return (
        <Td key={column}>
          <Delta value={row.change} kind={changeKind(metric)} />
        </Td>
      );
    }
    if (column === "share") {
      return (
        <Td key={column}>
          <span className="flex items-center justify-end gap-2">
            <ShareBar value={row.share ?? 0} color={channelColor(parseSource(row.source).channel)} className="w-12" />
            <span className="w-11 text-right">{formatPercent(row.share)}</span>
          </span>
        </Td>
      );
    }
    const text = formatMetric(column, row.values[column] ?? null, currency);
    return <Td key={column}>{isRate(column) ? <RateValue text={text} few={row.few} /> : text}</Td>;
  };

  return (
    <Card className="mt-4">
      <header className="flex min-h-[52px] flex-wrap items-center gap-x-2 gap-y-1 px-[18px] py-2">
        <h2 className="text-14 font-medium text-ink">{title}</h2>
        <span className="text-12.5 text-mute-2">{m("checkUpTo", { n: MAX_COMPARED_SOURCES })}</span>
        <div aria-hidden className="-ml-2 grow" />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {onSave ? <SaveChartButton chart={title} onClick={onSave} /> : null}
          <label className="mr-1.5 flex h-5 cursor-pointer items-center gap-[7px] text-12.5 whitespace-nowrap text-ink-2 select-none">
            <Checkbox checked={hideFew} onChange={onHideFew} />
            {m("hideFew", { noun: phrase })}
          </label>
          <Menu
            label={m("columns")}
            align="end"
            width={196}
            triggerClassName="flex h-8 items-center gap-[7px] rounded-md bg-white pr-[9px] pl-2.5 text-13 whitespace-nowrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] outline-none hover:bg-sunk focus-visible:shadow-focus data-[popup-open]:shadow-focus [&>svg]:pixel-center"
            trigger={
              <>
                <Icon icon={GridViewIcon} size={15} className="text-mute-2" />
                {m("columns")}
                <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
              </>
            }
          >
            <MenuLabel>{m("shownColumns")}</MenuLabel>
            {COLUMN_ORDER.map((column) => (
              <MenuCheckboxItem
                key={column}
                checked={column === metric || pickedColumns.includes(column)}
                disabled={column === metric}
                onChange={(checked) => onPickColumns(checked ? [...pickedColumns, column] : pickedColumns.filter((key) => key !== column))}
              >
                {columnLabel(column)}
              </MenuCheckboxItem>
            ))}
            {goalColumns.length > 0 ? <MenuLabel>{m("goals")}</MenuLabel> : null}
            {goalColumns.map((column) => (
              <MenuCheckboxItem
                key={column}
                checked={column === metric || pickedColumns.includes(column)}
                disabled={column === metric}
                onChange={(checked) => onPickColumns(checked ? [...pickedColumns, column] : pickedColumns.filter((key) => key !== column))}
              >
                {columnLabel(column, labels)}
              </MenuCheckboxItem>
            ))}
          </Menu>
        </div>
      </header>
      {loading ? (
        <div className="grid gap-2 border-t border-line-2 px-[18px] py-4">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-8" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="border-t border-line-2">
          {failed ? (
            <EmptyState icon={Alert02Icon} title={m("failed")}>
              {m("failedBody")}
            </EmptyState>
          ) : hiddenCount > 0 ? (
            <EmptyState
              icon={Search01Icon}
              title={m("allFew", { noun: phrase })}
              action={
                <Button size="sm" onClick={() => onHideFew(false)}>
                  {m("showAll", { n: hiddenCount, noun: phrase })}
                </Button>
              }
            >
              {m("allFewBody", { noun: phrase, n: FEW_VISITORS })}
            </EmptyState>
          ) : (
            <EmptyState icon={Search01Icon} title={m("noData", { noun: phrase })} />
          )}
        </div>
      ) : (
        <div aria-busy={stale || undefined} className={settling(stale)}>
          <Table className="[&_td]:h-12">
            <thead>
              <tr>
                <Th className="w-11" aria-label={m("compare")} />
                <Th align="left" className="!pl-0">
                  {noun}
                </Th>
                {columns.includes("visitors") ? sortHeader("visitors", columnLabel("visitors")) : null}
                {sortHeader(metric, metricName)}
                {after.map((column) => (column === "share" ? <Th key={column}>{columnLabel(column)}</Th> : sortHeader(column, columnLabel(column, labels))))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, index) => {
                const color = compared.get(row.source);
                return (
                  <tr key={row.source} className={cx("border-b border-line-2 last:border-b-0", color && "bg-sunk")}>
                    <Td className="w-11">
                      <Checkbox
                        checked={color !== undefined}
                        color={color}
                        disabled={!color && full}
                        label={color ? m("stopComparing", { noun: phrase }) : full ? m("compareFull", { n: MAX_COMPARED_SOURCES, noun: phrase }) : m("compareThis", { noun: phrase })}
                        onChange={(checked) => onToggle(row.source, checked)}
                      />
                    </Td>
                    <Td align="left" className="!pl-0">
                      <span className="flex items-center gap-2">
                        <Rank n={(current - 1) * PAGE_SIZE + index + 1} />
                        {labelOf ? (
                          <span className="max-w-[340px] truncate text-13.5 text-ink">{labelOf(row.source)}</span>
                        ) : (
                          <SourceLabel value={row.source} withDomain={ambiguous.has(row.source)} className="max-w-[340px]" />
                        )}
                      </span>
                    </Td>
                    {columns.includes("visitors") ? <Td>{formatNumber(row.visitors)}</Td> : null}
                    <Td>
                      <b className="font-medium text-ink">{isRate(metric) ? <RateValue text={formatMetric(metric, row.value, currency)} few={row.few} /> : formatMetric(metric, row.value, currency)}</b>
                    </Td>
                    {after.map((column) => cell(row, column))}
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination
            page={current}
            pages={pages}
            onPage={onPage}
            summary={
              <>
                {m("summary", { first: (current - 1) * PAGE_SIZE + 1, last: Math.min(current * PAGE_SIZE, rows.length), total: formatNumber(rows.length), noun: phrase })}
                {truncated ? m("truncated", { metric: metricName, n: RANKING_LIMIT }) : ""}
                {hiddenCount > 0 ? m("hidden", { n: hiddenCount }) : ""}
              </>
            }
          />
        </div>
      )}
    </Card>
  );
}
