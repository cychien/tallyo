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
import { channelColor, parseSource } from "../../lib/channels.js";
import { cx } from "../../lib/cx.js";
import { formatNumber, formatPercent } from "../../lib/format.js";
import { changeKind, formatMetric, isRate, type MetricLabelContext } from "../report/metrics.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { settling } from "../report/settling.js";
import { COLUMN_ORDER, type ColumnKey, columnLabel, FEW_VISITORS, type GoalColumn, MAX_COMPARED_SOURCES, PAGE_SIZE, RANKING_LIMIT, type SortKey, type SourceRow } from "./model.js";

function FewTag() {
  return <small className="rounded-[4px] bg-well px-[5px] py-px text-10.5 text-mute-2">樣本少</small>;
}

function RateValue({ text, few }: { readonly text: string; readonly few: boolean }) {
  return (
    <span className={cx("inline-flex items-baseline gap-1.5", few && "text-mute-2")} title={few ? `訪客少於 ${FEW_VISITORS} 位，比率容易大幅波動` : undefined}>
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
  title = "來源排行",
  noun = "來源",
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
        <span className="text-12.5 text-mute-2">勾選最多 {MAX_COMPARED_SOURCES} 個比較趨勢</span>
        <div aria-hidden className="-ml-2 grow" />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {onSave ? <SaveChartButton chart={title} onClick={onSave} /> : null}
          <label className="mr-1.5 flex h-5 cursor-pointer items-center gap-[7px] text-12.5 whitespace-nowrap text-ink-2 select-none">
            <Checkbox checked={hideFew} onChange={onHideFew} />
            隱藏樣本少的{noun}
          </label>
          <Menu
            label="欄位"
            align="end"
            width={196}
            triggerClassName="flex h-8 items-center gap-[7px] rounded-md bg-white pr-[9px] pl-2.5 text-13 whitespace-nowrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] outline-none hover:bg-sunk focus-visible:shadow-focus data-[popup-open]:shadow-focus [&>svg]:pixel-center"
            trigger={
              <>
                <Icon icon={GridViewIcon} size={15} className="text-mute-2" />
                欄位
                <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
              </>
            }
          >
            <MenuLabel>顯示的欄位</MenuLabel>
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
            {goalColumns.length > 0 ? <MenuLabel>目標</MenuLabel> : null}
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
            <EmptyState icon={Alert02Icon} title="排行暫時載不出來">
              稍後重新整理看看；問題持續的話，請聯絡我們。
            </EmptyState>
          ) : hiddenCount > 0 ? (
            <EmptyState
              icon={Search01Icon}
              title={`所有${noun}的樣本都太少`}
              action={
                <Button size="sm" onClick={() => onHideFew(false)}>
                  顯示全部 {hiddenCount} 個{noun}
                </Button>
              }
            >
              每個{noun}的訪客都少於 {FEW_VISITORS} 位。
            </EmptyState>
          ) : (
            <EmptyState icon={Search01Icon} title={`這段期間沒有${noun}資料`} />
          )}
        </div>
      ) : (
        <div aria-busy={stale || undefined} className={settling(stale)}>
          <Table className="[&_td]:h-12">
            <thead>
              <tr>
                <Th className="w-11" aria-label="比較" />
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
                        label={color ? `不再比較這個${noun}` : full ? `最多比較 ${MAX_COMPARED_SOURCES} 個${noun}` : `比較這個${noun}的趨勢`}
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
                第 {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, rows.length)} 個，共 {formatNumber(rows.length)} 個{noun}
                {truncated ? `(只列出${metricName}前 ${RANKING_LIMIT} 名)` : ""}
                {hiddenCount > 0 ? `，隱藏 ${hiddenCount} 個樣本少的來源` : ""}
              </>
            }
          />
        </div>
      )}
    </Card>
  );
}
