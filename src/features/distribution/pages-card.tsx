import type { MetricKey } from "../../../analytics/index.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, useSettledView } from "../report/settling.js";
import { CardBar } from "./card-bar.js";
import { MetricMenu } from "./metric-menu.js";
import { metricChoices, RANKING_METRICS } from "./metrics.js";
import type { DistributionPage } from "./page.js";
import { type CardRanking, RankingBars, rankingRows, useRanking } from "./ranking.js";
import type { PageTab } from "./view.js";

const TAB_LABELS: Readonly<Record<PageTab, string>> = { page: "頁面", landing_page: "進站頁", hostname: "網域" };

export function pagesRanking(tab: PageTab): CardRanking {
  return { dimension: tab, options: {}, label: `${TAB_LABELS[tab]}排行` };
}

/** Which pages were viewed, which pages visits started on, and on which hostnames. */
export function PagesCard({
  page,
  tab,
  metric,
  onChange,
  onSave,
}: {
  readonly page: DistributionPage;
  readonly tab: PageTab;
  readonly metric: MetricKey;
  readonly onChange: (patch: { readonly pages?: PageTab; readonly pagesMetric?: MetricKey }) => void;
  readonly onSave?: (() => void) | undefined;
}) {
  const spec = pagesRanking(tab);
  const ranking = useRanking(page, tab, metric, spec.options);
  const stale = isSettling(ranking);
  const shown = useSettledView({ tab, metric }, !stale);
  const rows = rankingRows(page, shown.tab, shown.metric, ranking.data, pagesRanking(shown.tab).options);
  return (
    <Card className="flex flex-col">
      <CardBar
        end={
          <>
            {onSave ? <SaveChartButton chart={spec.label} onClick={onSave} /> : null}
            <MetricMenu label="頁面排行的指標" value={metric} onChange={(next) => onChange({ pagesMetric: next })} choices={metricChoices(RANKING_METRICS, page.goals, true)} goals={page.goals} />
          </>
        }
      >
        <Segmented
          size="sm"
          label="頁面維度"
          value={tab}
          onChange={(next) => onChange({ pages: next })}
          options={(Object.keys(TAB_LABELS) as PageTab[]).map((value) => ({ value, label: TAB_LABELS[value] }))}
        />
      </CardBar>
      <RankingBars key={shown.tab} page={page} dimension={shown.tab} metric={shown.metric} result={ranking.data} loading={ranking.isPending} stale={stale} rows={rows} labelHeader={TAB_LABELS[shown.tab]} />
    </Card>
  );
}
