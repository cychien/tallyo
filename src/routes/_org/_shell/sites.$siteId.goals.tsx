import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { PlusIcon } from "@hugeicons/core-free-icons";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod/mini";

import { SERIES_COLORS } from "../../../components/charts/series-chips.js";
import { Button } from "../../../components/ui/button.js";
import { Notice } from "../../../components/ui/feedback.js";
import { GoalDialog, type GoalPrefill } from "../../../features/goals/goal-dialog.js";
import { EventsTable } from "../../../features/goals/events-table.js";
import { GoalTrendCard } from "../../../features/goals/goal-trend.js";
import { GoalsTable, MAX_CHECKED_GOALS } from "../../../features/goals/goals-table.js";
import { type Goal, useEventStats, useGoalTrends, useTopSources } from "../../../features/goals/queries.js";
import { Freshness } from "../../../features/report/freshness.js";
import { COMPARE_KEYS, RANGE_KEYS, type ReportSearch } from "../../../features/report/search.js";
import { ReportToolbar } from "../../../features/report/toolbar.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { errorMessage } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({ "zh-TW": { title: "事件與目標", create: "建立目標" }, en: { title: "Events & goals", create: "Create goal" } });

const goalsView = defineAgentView({
  name: "goals",
  description:
    "The 事件與目標 page. checkedGoals lists the goal ids whose conversions the trend chart compares, at most 6, " +
    "in the order their colors are assigned (ids from listGoals). range is today, yesterday, 7d, 30d, 90d, this_month, " +
    "last_month, 12mo or all_time; compare is previous or none. Set them to change what the page shows. " +
    "The tables come from the query tool: goal conversions and rates in a trend, each goal's top source in a " +
    "one-row `source` ranking, events in an `event` ranking of visitors and events.",
  schema: z.object({ checkedGoals: z.array(z.string()), range: z.string(), compare: z.string() }),
  writable: ["checkedGoals", "range", "compare"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/goals")({
  staticData: {
    description:
      "A site's goals and events over the range. Goals: completions (persons), conversion rate, change against the previous period, " +
      "top source under the attribution model, a trend comparing up to 6 checked goals, pin any number to the overview, " +
      "edit, copy or delete one. Events: every custom event with times fired, " +
      "persons, change and when it was last seen; an event no goal uses can be made a goal. 建立目標 creates a goal from a " +
      "page path pattern or an event name, with optional property conditions.",
    views: [goalsView],
  },
  loader: ({ context, params }) =>
    Promise.all([
      ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
      ensureActionQueryData(context, "getSite", { siteId: params.siteId }),
    ]).catch(routeActionErrors()),
  component: GoalsPage,
});

function GoalsPage() {
  const { siteId } = Route.useParams();
  const search = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const navigate = useNavigate({ from: "/sites/$siteId/goals" });
  const update = (patch: Partial<ReportSearch>) => void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const canAdmin = useCanAdmin();

  // The goals pinned when the page opens; pinning one later leaves the chart as it is.
  const [picked, setPicked] = useState<readonly string[]>(() => (site.pinnedGoals.length > 0 ? site.pinnedGoals : goals.slice(0, 3).map((goal) => goal.id)));
  const live = new Set(goals.map((goal) => goal.id));
  const checked = picked.filter((id) => live.has(id as never)).slice(0, MAX_CHECKED_GOALS);
  const colorOf = (goalId: string) => {
    const index = checked.indexOf(goalId);
    return index === -1 ? undefined : SERIES_COLORS[index];
  };
  const toggle = (goalId: string, on: boolean) => setPicked(on ? [...checked, goalId] : checked.filter((id) => id !== goalId));

  const [dialog, setDialog] = useState<{ readonly open: boolean; readonly prefill?: GoalPrefill | undefined; readonly editing?: Goal | undefined }>({ open: false });
  const openCreate = (prefill?: GoalPrefill) => setDialog({ open: true, prefill });

  const trends = useGoalTrends(siteId, search, goals);
  const topSources = useTopSources(siteId, search, goals);
  const events = useEventStats(siteId, search);

  const { ref } = useAgentView(goalsView, {
    get: () => ({ checkedGoals: [...checked], range: search.range, compare: search.compare }),
    set: (next) => {
      setPicked(next.checkedGoals.filter((id) => live.has(id as never)).slice(0, MAX_CHECKED_GOALS));
      const range = RANGE_KEYS.find((key) => key === next.range);
      const compare = COMPARE_KEYS.find((key) => key === next.compare);
      if ((range && range !== search.range) || (compare && compare !== search.compare)) {
        update({ ...(range ? { range } : {}), ...(compare ? { compare } : {}) });
      }
    },
  });

  const error = trends.error ?? events.error;

  return (
    <Page>
      <div ref={ref}>
        <PageHeader title={m("title")} status={<Freshness results={[...trends.results, events.result]} />} />
        <ReportToolbar
          siteId={siteId}
          search={search}
          onChange={update}
          resolved={trends.resolved ?? events.result?.meta.range}
          end={
            canAdmin ? (
              <Button variant="primary" icon={PlusIcon} onClick={() => openCreate()}>
                {m("create")}
              </Button>
            ) : undefined
          }
        />
        <div className="mt-4 grid gap-4">
          {error ? <Notice tone="error">{errorMessage(error)}</Notice> : null}
          {goals.length > 0 ? (
            <GoalTrendCard
              checked={checked.map((id) => ({ id, name: goals.find((goal) => goal.id === id)!.name, color: colorOf(id)! }))}
              results={trends.results}
              interval={trends.interval}
              onRemove={(goalId) => toggle(goalId, false)}
              stale={trends.stale}
            />
          ) : null}
          <GoalsTable
            siteId={siteId}
            goals={goals}
            totals={trends.totals}
            previousTotals={trends.previousTotals}
            comparing={trends.comparing}
            loading={trends.loading}
            stale={trends.stale || topSources.stale}
            sources={topSources.sources}
            checked={checked}
            colorOf={colorOf}
            onToggle={toggle}
            pinned={site.pinnedGoals}
            canAdmin={canAdmin}
            onEdit={(goal) => setDialog({ open: true, editing: goal })}
            onCreate={() => openCreate()}
          />
          <EventsTable
            rows={events.rows}
            goals={goals}
            comparing={events.comparing}
            loading={events.loading}
            stale={events.stale}
            truncated={events.truncated}
            canAdmin={canAdmin}
            onMakeGoal={(event) => openCreate({ match: { kind: "event", event } })}
          />
        </div>
      </div>
      <GoalDialog
        siteId={siteId}
        open={dialog.open}
        onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
        prefill={dialog.prefill}
        editing={dialog.editing}
        onCreated={(goal) => {
          if (checked.length < MAX_CHECKED_GOALS) setPicked([...checked, goal.id]);
        }}
      />
    </Page>
  );
}
