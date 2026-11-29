import { actionQueryOptions, callAndRefresh, useActionClient, useActionMutation } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { ArchiveIcon, Delete02Icon, MoreHorizontalIcon, PencilEdit02Icon, PlusIcon, Target02Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { Icon } from "../../components/icon.js";
import { ChannelTag } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/choice.js";
import { PinButton } from "../../components/ui/pin-button.js";
import { Delta, EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { FormError } from "../../components/ui/field.js";
import { pageOf, Pagination } from "../../components/ui/pagination.js";
import { Dialog, Menu, MenuItem, MenuSeparator, Tooltip } from "../../components/ui/overlay.js";
import { SortTh, Table, Td, Th, Tr } from "../../components/ui/table.js";
import { messages } from "../../i18n/index.js";
import { parseSource, sourceName } from "../../lib/channels.js";
import { changeOf, formatNumber, formatPercent } from "../../lib/format.js";
import { chooseLatest, useIntent } from "../../lib/latest-intent.js";
import { settling } from "../report/settling.js";
import { MatcherLabel } from "./matcher-label.js";
import type { SiteDetail } from "../../../actions/sites.js";
import type { Goal, GoalNumbers } from "./queries.js";

const m = messages({
  "zh-TW": {
    goals: "目標",
    empty: "還沒有目標",
    create: "建立目標",
    sub: "勾選最多 {n} 個比較趨勢",
    addToTrend: "加入趨勢",
    goal: "目標",
    conversions: "完成人數",
    rate: "轉換率",
    change: "較前期",
    topSource: "主要來源",
    pin: "釘選",
    more: "更多",
    showInTrend: "在趨勢圖顯示 {name}",
    moreFor: "{name} 的更多動作",
    edit: "修改",
    archive: "封存",
    delete: "刪除目標",
    summary: "第 {first}–{last} 個，共 {total} 個目標",
    pinned: "已釘選到總覽",
    unpinned: "未釘選",
    unpin: "已釘選到總覽，按一下取消",
    pinIt: "釘選到總覽",
    deleteTitle: "刪除目標「{name}」？",
    cancel: "取消",
    deleteBody: "它會從報表和總覽上消失；用到它的已存報表與漏斗會標示這個目標已刪除。原始事件不受影響，之後可以再建立一樣的目標。",
  },
  "zh-CN": {
    goals: "目标",
    empty: "还没有目标",
    create: "创建目标",
    sub: "最多勾选 {n} 个，对比趋势",
    addToTrend: "加入趋势",
    goal: "目标",
    conversions: "完成人数",
    rate: "转化率",
    change: "较上期",
    topSource: "主要来源",
    pin: "置顶",
    more: "更多",
    showInTrend: "在趋势图显示 {name}",
    moreFor: "{name} 的更多动作",
    edit: "编辑",
    archive: "归档",
    delete: "删除目标",
    summary: "第 {first}–{last} 个，共 {total} 个目标",
    pinned: "已置顶到概览",
    unpinned: "未置顶",
    unpin: "已置顶到概览，点击取消",
    pinIt: "置顶到概览",
    deleteTitle: "删除目标“{name}”？",
    cancel: "取消",
    deleteBody: "它会从报表和概览中消失；用到它的已保存报表与漏斗会标注这个目标已删除。原始事件不受影响，之后可以重新创建相同的目标。",
  },
  en: {
    goals: "Goals",
    empty: "No goals yet",
    create: "Create goal",
    sub: "Check up to {n} to compare trends",
    addToTrend: "Add to trend",
    goal: "Goal",
    conversions: "Completions",
    rate: "Conversion rate",
    change: "vs previous",
    topSource: "Top source",
    pin: "Pinned",
    more: "More",
    showInTrend: "Show {name} in the trend chart",
    moreFor: "More actions for {name}",
    edit: "Edit",
    archive: "Archive",
    delete: "Delete goal",
    summary: "{first}–{last} of {total} goals",
    pinned: "Pinned to overview",
    unpinned: "Not pinned",
    unpin: "Pinned to overview; click to unpin",
    pinIt: "Pin to overview",
    deleteTitle: "Delete the goal “{name}”?",
    cancel: "Cancel",
    deleteBody: "It disappears from reports and the overview; saved reports and funnels that use it will show it as deleted. Raw events aren't affected, and you can create the same goal again later.",
  },
});

export const MAX_CHECKED_GOALS = 6;

type SortKey = "conversions" | "rate" | "change";

/**
 * Every goal with its completions, rate, change and top source over the range. A goal's checkbox
 * puts it on the trend (in its line's color), the pin puts it on the overview.
 */
export function GoalsTable({
  siteId,
  goals,
  totals,
  previousTotals,
  comparing,
  loading,
  stale,
  sources,
  checked,
  colorOf,
  onToggle,
  pinned: savedPins,
  canAdmin,
  onEdit,
  onCreate,
}: {
  readonly siteId: string;
  readonly goals: readonly Goal[];
  readonly totals: ReadonlyMap<string, GoalNumbers>;
  readonly previousTotals: ReadonlyMap<string, number | null>;
  readonly comparing: boolean;
  readonly loading: boolean;
  /** Earlier numbers shown while the ones asked for load. */
  readonly stale: boolean;
  readonly sources: ReadonlyMap<string, { readonly loading: boolean; readonly source: string | null }>;
  readonly checked: readonly string[];
  readonly colorOf: (goalId: string) => string | undefined;
  readonly onToggle: (goalId: string, checked: boolean) => void;
  readonly pinned: readonly string[];
  readonly canAdmin: boolean;
  readonly onEdit: (goal: Goal) => void;
  readonly onCreate: () => void;
}) {
  const [sort, setSort] = useState<{ readonly key: SortKey; readonly order: "asc" | "desc" }>({ key: "conversions", order: "desc" });
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<Goal | null>(null);
  const client = useActionClient();
  const queryClient = useQueryClient();
  const pinKey = `goal-pins:${siteId}`;
  const pinned = useIntent<readonly string[]>(pinKey) ?? savedPins;
  const [pinError, setPinError] = useState<unknown>(null);

  const valueOf = (goal: Goal): number | null => {
    const numbers = totals.get(goal.id);
    if (sort.key === "conversions") return numbers?.conversions ?? null;
    if (sort.key === "rate") return numbers?.rate ?? null;
    return changeOf(numbers?.conversions, previousTotals.get(goal.id));
  };
  const sorted = [...goals].sort((a, b) => {
    const left = valueOf(a);
    const right = valueOf(b);
    if (left === right) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return sort.order === "desc" ? right - left : left - right;
  });
  const shown = pageOf(sorted, page);
  const sortBy = (key: SortKey) => {
    setSort((current) => ({ key, order: current.key === key && current.order === "desc" ? "asc" : "desc" }));
    setPage(1);
  };
  const archive = useActionMutation("archiveGoal");
  const togglePin = (goalId: string) => {
    setPinError(null);
    const { queryKey } = actionQueryOptions({ client, queryClient }, "getSite", { siteId });
    chooseLatest(
      pinKey,
      pinned.includes(goalId) ? pinned.filter((id) => id !== goalId) : [...pinned, goalId],
      async (goalIds: readonly string[]) => {
        const saved = queryClient.getQueryData<SiteDetail>(queryKey)?.pinnedGoals;
        if (saved?.join() !== goalIds.join()) await callAndRefresh({ client, queryClient }, "pinGoals", { siteId, goalIds: [...goalIds] });
      },
      (error) => {
        setPinError(error);
        void queryClient.invalidateQueries({ queryKey });
      },
    );
  };

  if (goals.length === 0) {
    return (
      <Card>
        <CardHeader title={m("goals")} />
        <EmptyState
          icon={Target02Icon}
          title={m("empty")}
          className="border-t border-line-2"
          action={
            canAdmin ? (
              <Button variant="primary" icon={PlusIcon} onClick={onCreate}>
                {m("create")}
              </Button>
            ) : null
          }
        />
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title={m("goals")} sub={m("sub", { n: MAX_CHECKED_GOALS })} />
      <Table aria-busy={stale || undefined} className={settling(stale)}>
        <thead>
          <tr>
            <Th className="w-11" aria-label={m("addToTrend")} />
            <Th align="left" className="!pl-0">
              {m("goal")}
            </Th>
            <SortTh active={sort.key === "conversions"} order={sort.order} onSort={() => sortBy("conversions")}>
              {m("conversions")}
            </SortTh>
            <SortTh active={sort.key === "rate"} order={sort.order} onSort={() => sortBy("rate")}>
              {m("rate")}
            </SortTh>
            {comparing ? (
              <SortTh active={sort.key === "change"} order={sort.order} onSort={() => sortBy("change")}>
                {m("change")}
              </SortTh>
            ) : null}
            <Th>{m("topSource")}</Th>
            <Th align="center">{m("pin")}</Th>
            <Th className="w-11" aria-label={m("more")} />
          </tr>
        </thead>
        <tbody>
          {shown.rows.map((goal) => {
            const isChecked = checked.includes(goal.id);
            const isPinned = pinned.includes(goal.id);
            const numbers = totals.get(goal.id);
            const source = sources.get(goal.id);
            return (
              <Tr key={goal.id} selected={isChecked}>
                <Td align="left" className="w-11">
                  <Checkbox
                    checked={isChecked}
                    onChange={(next) => onToggle(goal.id, next)}
                    color={colorOf(goal.id)}
                    disabled={!isChecked && checked.length >= MAX_CHECKED_GOALS}
                    label={m("showInTrend", { name: goal.name })}
                  />
                </Td>
                <Td align="left" className="!pl-0">
                  <div className="grid max-w-[22rem] min-w-40 py-2">
                    <b className="truncate text-13.5 font-medium text-ink">{goal.name}</b>
                    <MatcherLabel matcher={goal.match} />
                  </div>
                </Td>
                <Td>{loading && !numbers ? <Skeleton className="ml-auto h-3.5 w-12" /> : <b className="font-medium">{formatNumber(numbers?.conversions)}</b>}</Td>
                <Td>{loading && !numbers ? <Skeleton className="ml-auto h-3.5 w-10" /> : formatPercent(numbers?.rate)}</Td>
                {comparing ? (
                  <Td>
                    <Delta value={changeOf(numbers?.conversions, previousTotals.get(goal.id))} />
                  </Td>
                ) : null}
                <Td>
                  <TopSource state={source} />
                </Td>
                <Td align="center">
                  <PinToggle pinned={isPinned} readOnly={!canAdmin} onToggle={() => togglePin(goal.id)} />
                </Td>
                <Td className="w-11">
                  <Menu
                    label={m("moreFor", { name: goal.name })}
                    align="end"
                    triggerClassName="grid size-7 place-items-center rounded-[7px] text-ghost outline-none hover:bg-well hover:text-ink-2 focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink-2"
                    trigger={<Icon icon={MoreHorizontalIcon} size={15} />}
                  >
                    <MenuItem icon={PencilEdit02Icon} disabled={!canAdmin} onSelect={() => onEdit(goal)}>
                      {m("edit")}
                    </MenuItem>
                    <MenuItem icon={ArchiveIcon} disabled={!canAdmin || archive.isPending} onSelect={() => archive.mutate({ siteId, goalId: goal.id })}>
                      {m("archive")}
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem icon={Delete02Icon} tone="danger" disabled={!canAdmin} onSelect={() => setDeleting(goal)}>
                      {m("delete")}
                    </MenuItem>
                  </Menu>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </Table>
      <Pagination
        page={shown.current}
        pages={shown.pages}
        onPage={setPage}
        summary={m("summary", { first: shown.first, last: shown.last, total: formatNumber(goals.length) })}
      />
      {pinError ? (
        <div className="border-t border-line-2 px-[18px] py-3">
          <FormError error={pinError} />
        </div>
      ) : null}
      <DeleteGoalDialog siteId={siteId} goal={deleting} onClose={() => setDeleting(null)} />
    </Card>
  );
}

function TopSource({ state }: { readonly state: { readonly loading: boolean; readonly source: string | null } | undefined }) {
  if (!state || (state.loading && state.source === null)) return <Skeleton className="ml-auto h-3.5 w-28" />;
  if (state.source === null) return <span className="text-faint">–</span>;
  const parts = parseSource(state.source);
  return (
    <span className="inline-flex items-center gap-2" title={state.source}>
      <span className="text-ink-2">{sourceName(parts)}</span>
      <ChannelTag channel={parts.channel} />
    </span>
  );
}

function PinToggle({ pinned, readOnly, onToggle }: { readonly pinned: boolean; readonly readOnly: boolean; readonly onToggle: () => void }) {
  const label = readOnly ? (pinned ? m("pinned") : m("unpinned")) : pinned ? m("unpin") : m("pinIt");
  return (
    <Tooltip content={label}>
      <PinButton pinned={pinned} readOnly={readOnly} aria-label={label} iconSize={15} onClick={onToggle} className="inline-grid h-7 w-6 align-middle" />
    </Tooltip>
  );
}

function DeleteGoalDialog({ siteId, goal, onClose }: { readonly siteId: string; readonly goal: Goal | null; readonly onClose: () => void }) {
  const remove = useActionMutation("deleteGoal");
  return (
    <Dialog
      open={goal !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
          remove.reset();
        }
      }}
      title={goal ? m("deleteTitle", { name: goal.name }) : m("delete")}
      width={440}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {m("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              if (goal) remove.mutate({ siteId, goalId: goal.id }, { onSuccess: onClose });
            }}
          >
            {m("delete")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-13 leading-relaxed text-mute">
        <p>{m("deleteBody")}</p>
        <FormError error={remove.error} />
      </div>
    </Dialog>
  );
}
