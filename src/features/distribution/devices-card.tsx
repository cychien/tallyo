import type { MetricKey } from "../../../analytics/index.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { messages } from "../../i18n/index.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, useSettledView } from "../report/settling.js";
import { CardBar } from "./card-bar.js";
import { MetricMenu } from "./metric-menu.js";
import { metricChoices, RANKING_METRICS } from "./metrics.js";
import type { DistributionPage } from "./page.js";
import { type CardRanking, RankingBars, rankingRows, useRanking } from "./ranking.js";
import { DEVICE_TABS, type DeviceTab } from "./view.js";

const m = messages({
  "zh-TW": {
    browser: "瀏覽器", os: "作業系統", device: "裝置",
    browserRanking: "瀏覽器排行", osRanking: "作業系統排行", deviceRanking: "裝置排行",
    metric: "裝置排行的指標", dimension: "裝置維度",
  },
  "zh-CN": {
    browser: "浏览器", os: "操作系统", device: "设备",
    browserRanking: "浏览器排行", osRanking: "操作系统排行", deviceRanking: "设备排行",
    metric: "设备排行的指标", dimension: "设备维度",
  },
  en: {
    browser: "Browser", os: "OS", device: "Device",
    browserRanking: "Top browsers", osRanking: "Top operating systems", deviceRanking: "Top devices",
    metric: "Metric for the device ranking", dimension: "Device dimension",
  },
});

const TAB_LABELS: Readonly<Record<DeviceTab, string>> = { browser: m("browser"), os: m("os"), device: m("device") };
const RANKING_LABELS: Readonly<Record<DeviceTab, string>> = { browser: m("browserRanking"), os: m("osRanking"), device: m("deviceRanking") };

export function devicesRanking(tab: DeviceTab): CardRanking {
  return { dimension: tab, options: { detail: "revenue" }, label: RANKING_LABELS[tab] };
}

/** What visitors browse with: their browser, operating system or device class. */
export function DevicesCard({
  page,
  tab,
  metric,
  onChange,
  onSave,
}: {
  readonly page: DistributionPage;
  readonly tab: DeviceTab;
  readonly metric: MetricKey;
  readonly onChange: (patch: { readonly devices?: DeviceTab; readonly devicesMetric?: MetricKey }) => void;
  readonly onSave?: (() => void) | undefined;
}) {
  const spec = devicesRanking(tab);
  const ranking = useRanking(page, tab, metric, spec.options);
  const stale = isSettling(ranking);
  const shown = useSettledView({ tab, metric }, !stale);
  const rows = rankingRows(page, shown.tab, shown.metric, ranking.data, devicesRanking(shown.tab).options);
  return (
    <Card className="flex flex-col">
      <CardBar
        end={
          <>
            {onSave ? <SaveChartButton chart={spec.label} onClick={onSave} /> : null}
            <MetricMenu label={m("metric")} value={metric} onChange={(next) => onChange({ devicesMetric: next })} choices={metricChoices(RANKING_METRICS, page.goals, true)} goals={page.goals} />
          </>
        }
      >
        <Segmented
          size="sm"
          label={m("dimension")}
          value={tab}
          onChange={(next) => onChange({ devices: next })}
          options={DEVICE_TABS.map((value) => ({ value, label: TAB_LABELS[value] }))}
        />
      </CardBar>
      <RankingBars key={shown.tab} page={page} dimension={shown.tab} metric={shown.metric} result={ranking.data} loading={ranking.isPending} stale={stale} rows={rows} labelHeader={TAB_LABELS[shown.tab]} />
    </Card>
  );
}
