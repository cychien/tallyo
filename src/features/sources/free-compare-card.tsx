import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { type ReactNode, useState } from "react";

import type { Interval, MetricKey } from "../../../analytics/index.js";
import { SERIES_COLORS } from "../../components/charts/series.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { Popover } from "../../components/ui/overlay.js";
import { Table, Td, Th } from "../../components/ui/table.js";
import { messages } from "../../i18n/index.js";
import { formatMetric, lowerIsBetter, type MetricLabelContext, metricLabel } from "../report/metrics.js";
import type { ReportSearch } from "../report/search.js";
import { AddGroupButton, BUILDER_SAVE, GroupBuilder } from "./add-group.js";
import { CompareChart, type CompareLine, siteLine, useLineTrends } from "./compare-chart.js";
import { leadingText } from "./model.js";
import { type GroupText, useGroupText } from "./group-text.js";
import { SiteSwatch } from "./source-ranking-card.js";
import { type CompareGroup, groupFilters, MAX_COMPARED, withGroups } from "./search.js";

const m = messages({
  "zh-TW": {
    title: "比較中的組",
    count: "{n} / {max}",
    groups: "比較中的組",
    edit: "修改 {name}",
    remove: "不再比較 {name}",
    empty: "加入任何來源、渠道、UTM 或短連結，放在一起比較",
    group: "組",
    site: "全站",
    highest: "這一欄最高的一組",
    lowest: "這一欄最低的一組，跳出率越低越好",
  },
  "zh-CN": {
    title: "对比中的组",
    count: "{n} / {max}",
    groups: "对比中的组",
    edit: "修改 {name}",
    remove: "不再对比 {name}",
    empty: "添加任意来源、渠道、UTM 或短链接，放在一起对比",
    group: "组",
    site: "全站",
    highest: "该列中最高的一组",
    lowest: "该列中最低的一组，跳出率越低越好",
  },
  en: {
    title: "Compared groups",
    count: "{n} of {max}",
    groups: "Compared groups",
    edit: "Edit {name}",
    remove: "Stop comparing {name}",
    empty: "Add any source, channel, UTM value or short link to compare them side by side",
    group: "Group",
    site: "Whole site",
    highest: "The highest of the groups in this column",
    lowest: "The lowest of the groups in this column: a lower bounce rate is better",
  },
});

/** The numbers every group is read by, the compared metric among them. */
const TABLE_METRICS: readonly MetricKey[] = ["pageviews", "visitors", "revenue", "revenue_rate", "revenue_per_visitor", "bounce_rate"];

/**
 * Groups of any dimension or combined conditions, side by side: their lines over the range, then
 * their totals with the best of each column marked. Groups may overlap, so nothing is summed or shared out.
 */
export function FreeCompareCard({
  siteId,
  search,
  groups,
  onGroups,
  metric,
  labels,
  currency,
  interval,
  baseline,
  controls,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly groups: readonly CompareGroup[];
  readonly onGroups: (groups: readonly CompareGroup[]) => void;
  readonly metric: MetricKey;
  readonly labels: MetricLabelContext;
  readonly currency: string;
  readonly interval: Interval;
  readonly baseline: boolean;
  readonly controls: ReactNode;
}) {
  const { groupText } = useGroupText(siteId);
  const texts = groups.map(groupText);
  const columns: readonly MetricKey[] = TABLE_METRICS.includes(metric) ? TABLE_METRICS : [TABLE_METRICS[0]!, metric, ...TABLE_METRICS.slice(1)];
  const groupLines: CompareLine[] = groups.map((group, index) => ({
    key: `group-${index}-${JSON.stringify(group.filters)}`,
    label: texts[index]!.title,
    color: SERIES_COLORS[index]!,
    filters: groupFilters(search.filters, group),
  }));
  const lines = baseline && groups.length > 0 ? [...groupLines, siteLine(search)] : groupLines;
  const trends = useLineTrends(siteId, search, lines, [...new Set([metric, ...columns])], interval);
  const totals = (index: number) => trends.results[index]?.totals;
  const best = new Map(
    columns.map((column) => [
      column,
      leadingText(
        groups.map((_, index) => totals(index)?.[column] ?? null),
        (value) => formatMetric(column, value, currency),
        lowerIsBetter(column),
      ),
    ]),
  );
  const replace = (index: number, group: CompareGroup) => onGroups(withGroups(groups.slice(0, index), [group, ...groups.slice(index + 1)]));

  return (
    <Card className="mt-4">
      <header className="flex min-h-[52px] flex-wrap items-center gap-x-2 gap-y-1 px-[18px] py-2">
        <h2 className="text-14 font-medium text-ink">{m("title")}</h2>
        <span className="text-12.5 text-mute-2">{m("count", { n: groups.length, max: MAX_COMPARED })}</span>
        <div aria-hidden className="-ml-2 grow" />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">{controls}</div>
      </header>
      <ul aria-label={m("groups")} className="flex flex-wrap items-center gap-1.5 px-[18px] pb-2">
        {groups.map((group, index) => (
          <GroupChip
            key={groupLines[index]!.key}
            siteId={siteId}
            group={group}
            text={texts[index]!}
            color={SERIES_COLORS[index]!}
            onChange={(next) => replace(index, next)}
            onRemove={() => onGroups(groups.filter((_, i) => i !== index))}
          />
        ))}
        <li>
          <AddGroupButton siteId={siteId} search={search} groups={groups} onAdd={(added) => onGroups(withGroups(groups, added))} />
        </li>
      </ul>
      <div className="px-[18px] pt-1 pb-3">
        <CompareChart lines={lines} trends={trends} metric={metric} interval={interval} empty={m("empty")} />
      </div>
      {groups.length > 0 ? (
        <Table className="border-t border-line-2 [&_td]:h-12">
          <thead>
            <tr>
              <Th align="left">{m("group")}</Th>
              {columns.map((column) => (
                <Th key={column}>{metricLabel(column, labels)}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {baseline ? (
              <tr className="border-b border-line-2 bg-sunk text-ink-2">
                <Td align="left">
                  <span className="flex items-center gap-2.5">
                    <SiteSwatch width={10} />
                    <span className="text-13.5 font-medium text-ink">{m("site")}</span>
                  </span>
                </Td>
                {columns.map((column) => (
                  <Td key={column}>{formatMetric(column, trends.results[groups.length]?.totals[column] ?? null, currency)}</Td>
                ))}
              </tr>
            ) : null}
            {groups.map((_, index) => (
              <tr key={groupLines[index]!.key} className="border-b border-line-2 last:border-b-0">
                <Td align="left">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <i className="size-2.5 shrink-0 rounded-[3px]" style={{ background: SERIES_COLORS[index] }} />
                    <span className="max-w-[300px] truncate text-13.5 font-medium text-ink">{texts[index]!.title}</span>
                    {texts[index]!.detail ? <span className="max-w-[280px] truncate text-12 text-mute-2">{texts[index]!.detail}</span> : null}
                  </span>
                </Td>
                {columns.map((column) => {
                  const value = totals(index)?.[column] ?? null;
                  const leads = value !== null && formatMetric(column, value, currency) === best.get(column);
                  return (
                    <Td key={column} title={leads ? m(lowerIsBetter(column) ? "lowest" : "highest") : undefined}>
                      {!totals(index) ? (
                        <span className="text-faint">…</span>
                      ) : leads ? (
                        <mark className="-mr-1.5 rounded-[5px] bg-brand-soft px-1.5 py-0.5 font-semibold text-brand-ink">{formatMetric(column, value, currency)}</mark>
                      ) : (
                        formatMetric(column, value, currency)
                      )}
                    </Td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}
    </Card>
  );
}

function GroupChip({
  siteId,
  group,
  text,
  color,
  onChange,
  onRemove,
}: {
  readonly siteId: string;
  readonly group: CompareGroup;
  readonly text: GroupText;
  readonly color: string;
  readonly onChange: (group: CompareGroup) => void;
  readonly onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex h-[26px] min-w-0 items-center rounded-[7px] bg-well text-12.5 font-medium text-ink">
      <Popover
        open={open}
        onOpenChange={setOpen}
        label={m("edit", { name: text.title })}
        bare
        triggerClassName="flex h-full min-w-0 items-center gap-1.5 rounded-l-[7px] pr-1 pl-[9px] outline-none hover:bg-well-2 focus-visible:shadow-focus"
        trigger={
          <>
            <i className="size-2 shrink-0 rounded-[2px]" style={{ background: color }} />
            {group.name === undefined && text.count === null && text.detail ? <span className="shrink-0 font-normal text-mute-2">{text.detail}</span> : null}
            <span className="max-w-[260px] truncate">{text.title}</span>
            {text.count ? <span className="shrink-0 rounded-[5px] bg-white px-1.5 text-11 font-normal text-mute">{text.count}</span> : null}
          </>
        }
      >
        <GroupBuilder
          siteId={siteId}
          initial={group}
          submitLabel={BUILDER_SAVE}
          onSubmit={(next) => {
            onChange(next);
            setOpen(false);
          }}
        />
      </Popover>
      <button
        type="button"
        aria-label={m("remove", { name: text.title })}
        onClick={onRemove}
        className="mr-1 grid size-4 shrink-0 place-items-center rounded-[4px] text-faint outline-none hover:bg-white hover:text-ink focus-visible:shadow-focus"
      >
        <Icon icon={Cancel01Icon} size={12} />
      </button>
    </li>
  );
}
