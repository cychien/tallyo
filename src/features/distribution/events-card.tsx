
import type { GoalSummary } from "../../../actions/goals.js";
import { Badge } from "../../components/ui/badge.js";
import { Card } from "../../components/ui/card.js";
import { messages } from "../../i18n/index.js";
import { formatMetric, metricLabel } from "../report/metrics.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, useSettledView } from "../report/settling.js";
import { CardBar, CardTitle } from "./card-bar.js";
import { MetricMenu } from "./metric-menu.js";
import { EVENT_METRICS } from "./metrics.js";
import type { DistributionPage } from "./page.js";
import { type CardRanking, RankingBars, rankingRows, useRanking } from "./ranking.js";
import type { DistributionState } from "./view.js";
import { joinList } from "../../lib/format.js";

const m = messages({
  "zh-TW": { ranking: "事件排行", goal: "目標", metric: "事件排行的指標", events: "事件" },
  "zh-CN": { ranking: "事件排行", goal: "目标", metric: "事件排行的指标", events: "事件" },
  en: { ranking: "Top events", goal: "Goal", metric: "Metric for the event ranking", events: "Events" },
});

const PAGEVIEW_EVENT = "$pageview";

/** One more than the 50 shown, since pageviews come out of the list. */
export const EVENTS_RANKING: CardRanking = { dimension: "event", options: { extra: ["events"], limit: 51 }, label: m("ranking") };

/** The goals an event completes on its own: event goals on that name. */
function goalsOf(goals: readonly GoalSummary[], event: string): readonly GoalSummary[] {
  return goals.filter((goal) => goal.match.kind === "event" && goal.match.event === event);
}

/** Custom events ranked, pageviews left to the pages card; events that are goals say so. */
export function EventsCard({
  page,
  metric,
  onChange,
  onSave,
}: {
  readonly page: DistributionPage;
  readonly metric: DistributionState["eventsMetric"];
  readonly onChange: (patch: { readonly eventsMetric?: DistributionState["eventsMetric"] }) => void;
  readonly onSave?: (() => void) | undefined;
}) {
  const ranking = useRanking(page, EVENTS_RANKING.dimension, metric, EVENTS_RANKING.options);
  const stale = isSettling(ranking);
  const shownMetric = useSettledView(metric, !stale);
  const other = shownMetric === "visitors" ? "events" : "visitors";
  const result = ranking.data ? { ...ranking.data, rows: ranking.data.rows.filter((row) => row.value !== PAGEVIEW_EVENT).slice(0, 50) } : undefined;
  const rows = rankingRows(page, "event", shownMetric, result, {
    tag: (event) =>
      goalsOf(page.goals, event).length > 0 ? (
        <Badge tone="green" size="sm" className="font-medium text-brand-ink">
          {m("goal")}
        </Badge>
      ) : null,
    extraTip: (row) => {
      const goals = goalsOf(page.goals, row.value);
      return [
        { muted: true, label: metricLabel(other), value: formatMetric(other, row.values[other], ranking.data?.meta.currency ?? "TWD") },
        ...(goals.length > 0 ? [{ muted: true, divided: true, label: m("goal"), value: joinList(goals.map((goal) => goal.name)) }] : []),
      ];
    },
  });
  return (
    <Card className="flex flex-col">
      <CardBar
        end={
          <>
            {onSave ? <SaveChartButton chart={EVENTS_RANKING.label} onClick={onSave} /> : null}
            <MetricMenu label={m("metric")} value={metric} onChange={(next) => onChange({ eventsMetric: next === "events" ? "events" : "visitors" })} choices={EVENT_METRICS} goals={page.goals} />
          </>
        }
      >
        <CardTitle>{m("events")}</CardTitle>
      </CardBar>
      <RankingBars page={page} dimension="event" metric={shownMetric} result={result} loading={ranking.isPending} stale={stale} rows={rows} labelHeader={m("events")} />
    </Card>
  );
}
