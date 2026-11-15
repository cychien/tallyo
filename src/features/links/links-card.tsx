import { ArrowDown01Icon, GridViewIcon, Link01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";

import type { LinkSummary } from "../../../actions/links.js";
import { Sparkline } from "../../components/charts/small-charts.js";
import { Icon } from "../../components/icon.js";
import { Segmented } from "../../components/ui/choice.js";
import { Card } from "../../components/ui/card.js";
import { EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { Menu, MenuCheckboxItem, MenuLabel } from "../../components/ui/overlay.js";
import { Pagination } from "../../components/ui/pagination.js";
import { SortTh, Table, Td, Th } from "../../components/ui/table.js";
import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber } from "../../lib/format.js";
import { formatMetric, type MetricLabelContext, metricLabel } from "../report/metrics.js";
import { type GoalColumn, isGoalColumn } from "../sources/model.js";
import { settling } from "../report/settling.js";
import { COLUMN_LABELS, COLUMN_ORDER, type LinkColumn, type LinkRow, type LinkTab, type LinkView, type SortKey } from "./model.js";

const m = messages({
  "zh-TW": {
    link: "連結",
    owner: "對象",
    tag: "標籤",
    archived: "已封存",
    totalLinks: "共 {n} 條連結",
    totalOwners: "共 {n} 個對象",
    totalTags: "共 {n} 個標籤",
    view: "檢視",
    columns: "欄位",
    shownColumns: "顯示的欄位",
    goals: "目標",
    actions: "動作",
    noClicks: "還沒有點擊",
    copied: "已複製短網址",
    copyFailed: "無法複製",
    blocked: "已停用",
    copyShort: "複製短網址",
    linkCount: "{n} 條連結",
    more: "更多",
    emptyTitle: "還沒有追蹤連結",
    emptyBody: "給網紅、媒體或你自己的 LINE、電子報各一條專屬連結，點擊、訪客和訂單都會記在那條連結上。",
  },
  en: {
    link: "Links",
    owner: "Partners",
    tag: "Tags",
    archived: "Archived",
    totalLinks: { one: "{n} link", other: "{n} links" },
    totalOwners: { one: "{n} partner", other: "{n} partners" },
    totalTags: { one: "{n} tag", other: "{n} tags" },
    view: "View",
    columns: "Columns",
    shownColumns: "Shown columns",
    goals: "Goals",
    actions: "Actions",
    noClicks: "No clicks yet",
    copied: "Short link copied",
    copyFailed: "Couldn't copy",
    blocked: "Disabled",
    copyShort: "Copy short link",
    linkCount: { one: "{n} link", other: "{n} links" },
    more: "More",
    emptyTitle: "No tracked links yet",
    emptyBody: "Give each influencer, publication, or your own LINE and newsletter a link of its own; clicks, visitors and orders are all recorded on that link.",
  },
});

export const PAGE_SIZE = 10;

const TOOLBAR_BUTTON =
  "flex h-8 items-center gap-[7px] rounded-md bg-white pr-[9px] pl-2.5 text-13 whitespace-nowrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] outline-none hover:bg-sunk focus-visible:shadow-focus data-[popup-open]:shadow-focus [&>svg]:pixel-center";

const TAB_OPTIONS = [
  { value: "link", label: m("link") },
  { value: "owner", label: m("owner") },
  { value: "tag", label: m("tag") },
  { value: "archived", label: m("archived") },
] as const;

const VIEW_TOTAL = { link: "totalLinks", owner: "totalOwners", tag: "totalTags" } as const satisfies Record<LinkView, string>;

export function LinksCard({
  tab,
  onTab,
  rows,
  loading,
  stale,
  currency,
  columns,
  onColumns,
  sort,
  order,
  onSort,
  page,
  onPage,
  rowMenu,
  empty,
  goalColumns,
  labels,
}: {
  readonly tab: LinkTab;
  readonly onTab: (tab: LinkTab) => void;
  readonly rows: readonly LinkRow[];
  readonly loading: boolean;
  readonly stale: boolean;
  readonly currency: string;
  readonly columns: readonly LinkColumn[];
  readonly onColumns: (columns: readonly LinkColumn[]) => void;
  readonly sort: SortKey | null;
  readonly order: "asc" | "desc";
  readonly onSort: (sort: SortKey) => void;
  readonly page: number;
  readonly onPage: (page: number) => void;
  readonly rowMenu: (row: LinkRow) => ReactNode;
  readonly empty: ReactNode;
  /** The site's goals, each a column to pick. */
  readonly goalColumns: readonly GoalColumn[];
  readonly labels: MetricLabelContext;
}) {
  const view: LinkView = tab === "archived" ? "link" : tab;
  const labelOf = (column: LinkColumn) => (isGoalColumn(column) ? metricLabel(column, labels) : COLUMN_LABELS[column]);
  const shownColumns = [...COLUMN_ORDER, ...goalColumns].filter((column) => columns.includes(column) && (column !== "owner" || view === "link"));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  const sortHeader = (key: SortKey) => (
    <SortTh key={key} active={sort === key} order={order} onSort={() => onSort(key)}>
      {labelOf(key as LinkColumn)}
    </SortTh>
  );
  const metricCell = (row: LinkRow, column: Exclude<LinkColumn, "owner" | "clicks" | "trend">) => <Td key={column}>{formatMetric(column, row.values[column] ?? (column === "revenue_rate" || column === "revenue_per_visitor" ? null : 0), currency)}</Td>;

  return (
    <Card className="mt-4">
      <header className="flex min-h-[52px] flex-wrap items-center gap-x-2 gap-y-1 px-[18px] py-2">
        <Segmented label={m("view")} size="sm" value={tab} onChange={onTab} options={TAB_OPTIONS} />
        <div className="ml-auto flex items-center gap-2">
          <Menu
            label={m("columns")}
            align="end"
            width={196}
            triggerClassName={TOOLBAR_BUTTON}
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
              <MenuCheckboxItem key={column} checked={columns.includes(column)} onChange={(checked) => onColumns(checked ? [...columns, column] : columns.filter((key) => key !== column))}>
                {labelOf(column)}
              </MenuCheckboxItem>
            ))}
            {goalColumns.length > 0 ? <MenuLabel>{m("goals")}</MenuLabel> : null}
            {goalColumns.map((column) => (
              <MenuCheckboxItem key={column} checked={columns.includes(column)} onChange={(checked) => onColumns(checked ? [...columns, column] : columns.filter((key) => key !== column))}>
                {labelOf(column)}
              </MenuCheckboxItem>
            ))}
          </Menu>
        </div>
      </header>
      {loading ? (
        <div className="grid gap-2 border-t border-line-2 px-[18px] py-4">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-10" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="border-t border-line-2">{empty}</div>
      ) : (
        <div aria-busy={stale || undefined} className={settling(stale)}>
          <Table className="[&_td]:h-[58px] [&_td]:py-2">
            <thead>
              <tr>
                <Th align="left">{m(view)}</Th>
                {shownColumns.map((column) =>
                  column === "owner" ? (
                    <Th key={column} align="left">
                      {m("owner")}
                    </Th>
                  ) : column === "trend" ? (
                    <Th key={column} align="left">
                      {COLUMN_LABELS.trend}
                    </Th>
                  ) : (
                    sortHeader(column)
                  ),
                )}
                <Th className="w-11" aria-label={m("actions")} />
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.key} className="border-b border-line-2 last:border-b-0">
                  <Td align="left">{row.link ? <LinkName link={row.link} /> : <GroupName row={row} view={view} />}</Td>
                  {shownColumns.map((column) => {
                    if (column === "owner") return <Td key={column} align="left">{row.link?.owner ? <span className="text-13 text-ink-2">{row.link.owner.name}</span> : <span className="text-faint">–</span>}</Td>;
                    if (column === "clicks") return <Td key={column}>{formatNumber(row.clicks)}</Td>;
                    if (column === "trend") return <Td key={column} align="left" className="w-[112px]">{row.daily.some((count) => count > 0) ? <Sparkline values={row.daily} width={88} height={26} area /> : <span className="text-12 text-faint">{m("noClicks")}</span>}</Td>;
                    return metricCell(row, column);
                  })}
                  <Td className="w-11 pr-3">{rowMenu(row)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={current} pages={pages} onPage={onPage} summary={m(VIEW_TOTAL[view], { n: formatNumber(rows.length), count: rows.length })} />
        </div>
      )}
    </Card>
  );
}

export function copyShortUrl(url: string) {
  void navigator.clipboard.writeText(url).then(
    () => toast({ title: m("copied"), description: url }),
    () => toast({ title: m("copyFailed"), description: url }),
  );
}

function LinkName({ link }: { readonly link: LinkSummary }) {
  const short = link.shortUrl?.replace(/^https:\/\//, "") ?? "";
  return (
    <span className="grid min-w-0">
      <span className="flex min-w-0 items-center gap-2">
        <b className="truncate text-13.5 leading-5 font-medium text-ink">{link.name}</b>
        {link.blocked ? <span className="rounded-[5px] bg-danger-soft px-1.5 py-px text-11 text-danger">{m("blocked")}</span> : null}
      </span>
      <span className="flex items-center gap-1.5">
        {short ? (
          <button type="button" onClick={() => copyShortUrl(link.shortUrl!)} title={m("copyShort")} className="shrink-0 font-mono text-11 text-mute-2 hover:text-ink">
            {short}
          </button>
        ) : null}
        {link.tags.length > 0 ? <TagRow tags={link.tags} /> : null}
      </span>
    </span>
  );
}

const TAG = "flex h-[18px] shrink-0 items-center rounded-[5px] bg-well px-1.5 text-11 text-ink-2";

/** Tags on one line: as many as fit, then +N. Hidden tags stay laid out (invisible, clipped) so the column keeps asking for room to show them all. */
function TagRow({ tags }: { readonly tags: readonly string[] }) {
  const row = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(tags.length);
  useLayoutEffect(() => {
    const element = row.current;
    if (!element) return;
    const fit = () => {
      const items = [...element.querySelectorAll<HTMLElement>("[data-tag]")];
      const more = element.querySelector<HTMLElement>("[data-more]");
      const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
      const room = element.clientWidth;
      const widths = items.map((item) => item.offsetWidth);
      const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
      if (total <= room) return setShown(widths.length);
      let used = more?.offsetWidth ?? 0;
      let count = 0;
      while (count < widths.length && used + widths[count]! + gap <= room) used += widths[count++]! + gap;
      setShown(count);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tags]);
  const hidden = tags.slice(shown);
  return (
    <span ref={row} className="flex h-[18px] min-w-6 shrink-[999] flex-wrap items-center gap-1 overflow-hidden">
      {tags.map((tag, index) => (
        <span key={tag} data-tag className={cx(TAG, index >= shown && "invisible")} style={{ order: index < shown ? 0 : 2 }}>
          {tag}
        </span>
      ))}
      <span data-more title={hidden.join("、")} className={cx(TAG, "text-mute-2", hidden.length === 0 && "invisible")} style={{ order: hidden.length > 0 ? 1 : 3 }}>
        +{Math.max(1, hidden.length)}
      </span>
    </span>
  );
}

function GroupName({ row, view }: { readonly row: LinkRow; readonly view: LinkView }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {view === "tag" ? <span className="rounded-md bg-well px-2 py-0.5 text-12.5 text-ink-2">{row.label}</span> : <b className="truncate text-13.5 font-medium text-ink">{row.label}</b>}
      <span className="text-12 text-mute-2">{m("linkCount", { n: row.linkCount })}</span>
    </span>
  );
}

export function RowMenuTrigger({ children }: { readonly children: ReactNode }) {
  return (
    <Menu
      label={m("more")}
      align="end"
      width={200}
      triggerClassName="grid size-7 place-items-center rounded-md text-faint outline-none hover:bg-well hover:text-ink focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink"
      trigger={<Icon icon={MoreHorizontalIcon} size={16} />}
    >
      {children}
    </Menu>
  );
}

export function NoLinks({ action }: { readonly action: ReactNode }) {
  return (
    <EmptyState icon={Link01Icon} title={m("emptyTitle")} action={action}>
      {m("emptyBody")}
    </EmptyState>
  );
}
