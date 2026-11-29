import { ArrowDown01Icon } from "@hugeicons/core-free-icons";

import type { DimensionName, MetricKey } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { Menu, MenuCheckItem } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, useSettledView } from "../report/settling.js";
import { CardBar } from "./card-bar.js";
import { MetricMenu } from "./metric-menu.js";
import { metricChoices, RANKING_METRICS } from "./metrics.js";
import type { DistributionPage } from "./page.js";
import { type CardRanking, RankingBars, rankingRows, useRanking } from "./ranking.js";
import { type AcquisitionTab, UTM_DIMENSIONS, type UtmDimension } from "./view.js";

const m = messages({
  "zh-TW": {
    channel: "渠道", referrer: "來源網域", utm: "UTM",
    ranking: "{name}排行", utmRanking: "{name} 排行",
    metric: "來源排行的指標", dimension: "來源維度", utmField: "UTM 欄位",
  },
  "zh-CN": {
    channel: "渠道", referrer: "来源域名", utm: "UTM",
    ranking: "{name}排行", utmRanking: "{name} 排行",
    metric: "来源排行的指标", dimension: "来源维度", utmField: "UTM 字段",
  },
  en: {
    channel: "Channel", referrer: "Referrer", utm: "UTM",
    ranking: "Top {name}", utmRanking: "Top {name}",
    metric: "Metric for the source ranking", dimension: "Source dimension", utmField: "UTM field",
  },
});
const RANKING_NAMES = messages({
  "zh-TW": { channel: "渠道", referrer: "來源網域", utm: "UTM" },
  "zh-CN": { channel: "渠道", referrer: "来源域名", utm: "UTM" },
  en: { channel: "channels", referrer: "referrers", utm: "UTM" },
});

const TAB_LABELS: Readonly<Record<AcquisitionTab, string>> = { channel: m("channel"), referrer: m("referrer"), utm: m("utm") };
const UTM_LABELS: Readonly<Record<UtmDimension, string>> = { utm_source: "utm_source", utm_medium: "utm_medium", campaign: "utm_campaign", utm_content: "utm_content", utm_term: "utm_term" };

export function acquisitionRanking(tab: AcquisitionTab, utm: UtmDimension): CardRanking {
  return { dimension: tab === "utm" ? utm : tab, options: { detail: "revenue" }, label: tab === "utm" ? m("utmRanking", { name: UTM_LABELS[utm] }) : m("ranking", { name: RANKING_NAMES(tab) }) };
}

/** Where visitors came from: channel, referrer domain or a UTM field. */
export function AcquisitionCard({
  page,
  tab,
  utm,
  metric,
  onChange,
  onSave,
}: {
  readonly page: DistributionPage;
  readonly tab: AcquisitionTab;
  readonly utm: UtmDimension;
  readonly metric: MetricKey;
  readonly onChange: (patch: { readonly acquisition?: AcquisitionTab; readonly utm?: UtmDimension; readonly acquisitionMetric?: MetricKey }) => void;
  readonly onSave?: (() => void) | undefined;
}) {
  const spec = acquisitionRanking(tab, utm);
  const ranking = useRanking(page, spec.dimension, metric, spec.options);
  const stale = isSettling(ranking);
  const shown = useSettledView({ tab, utm, metric }, !stale);
  const shownSpec = acquisitionRanking(shown.tab, shown.utm);
  const dimension: DimensionName = shownSpec.dimension;
  const rows = rankingRows(page, dimension, shown.metric, ranking.data, shownSpec.options);
  return (
    <Card className="flex flex-col">
      <CardBar
        end={
          <>
            {onSave ? <SaveChartButton chart={spec.label} onClick={onSave} /> : null}
            <MetricMenu label={m("metric")} value={metric} onChange={(next) => onChange({ acquisitionMetric: next })} choices={metricChoices(RANKING_METRICS, page.goals, true)} goals={page.goals} />
          </>
        }
      >
        <Segmented
          size="sm"
          label={m("dimension")}
          value={tab}
          onChange={(next) => onChange({ acquisition: next })}
          options={(Object.keys(TAB_LABELS) as AcquisitionTab[]).map((value) => ({ value, label: TAB_LABELS[value] }))}
        />
      </CardBar>
      <RankingBars
        key={dimension}
        page={page}
        dimension={dimension}
        metric={shown.metric}
        result={ranking.data}
        loading={ranking.isPending}
        stale={stale}
        rows={rows}
        labelHeader={
          shown.tab === "utm" ? (
            <Menu
              label={m("utmField")}
              triggerClassName="-ml-1 flex h-6 items-center gap-1 rounded-[6px] px-1 text-12 font-medium text-ink-2 outline-none hover:bg-well focus-visible:shadow-focus data-[popup-open]:bg-well"
              trigger={
                <>
                  {UTM_LABELS[utm]}
                  <Icon icon={ArrowDown01Icon} size={12} className="text-faint" />
                </>
              }
            >
              {UTM_DIMENSIONS.map((field) => (
                <MenuCheckItem key={field} checked={field === utm} onSelect={() => onChange({ utm: field })}>
                  {UTM_LABELS[field]}
                </MenuCheckItem>
              ))}
            </Menu>
          ) : (
            TAB_LABELS[shown.tab]
          )
        }
      />
    </Card>
  );
}
