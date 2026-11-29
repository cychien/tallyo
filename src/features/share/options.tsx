import type { ReactNode } from "react";

import { DASHBOARD_METRICS, FEED_TYPES, SUMMARY_HIGHLIGHTS, type WidgetSpec } from "../../../embeds/types.js";
import { Checkbox, Segmented, Switch } from "../../components/ui/choice.js";
import { Input } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": {
    scope: "計算範圍",
    scopeSite: "整個網站",
    scopePage: "這一頁",
    text: "文字",
    textPlaceholder: "{n} 人正在看這個網站",
    textHint: "用 {n} 代表人數",
    empty: "沒有人時",
    hide: "隱藏",
    range: "時間範圍",
    r30m: "30 分鐘",
    r24h: "24 小時",
    today: "今天",
    d7: "近 7 天",
    d30: "近 30 天",
    d90: "近 90 天",
    year: "今年",
    y1: "過去一年",
    w26: "過去 26 週",
    count: "計算",
    views: "瀏覽次數",
    visitors: "訪客",
    ranking: "排行",
    top4: "前 4 名",
    noRanking: "不顯示",
    metrics: "要公開的數字",
    orders: "訂單",
    revenue: "營收",
    conversion: "轉換率",
    types: "要顯示的動態",
    purchase: "購買",
    total: "過去 24 小時加總",
    goal: "完成目標",
    pageview: "有人在看哪一頁",
    city: "顯示城市",
    cityHint: "例如「台中的顧客」；關掉就只寫「有顧客」",
    mainMetric: "主要數字",
    highlights: "亮點",
    hCity: "最多人來的城市",
    hSource: "成長最快的來源",
    hHour: "最熱時段",
    hPage: "最多人看的頁面",
    cell: "每一格算",
    visits: "造訪",
  },
  "zh-CN": {
    scope: "计算范围",
    scopeSite: "整个网站",
    scopePage: "这一页",
    text: "文字",
    textPlaceholder: "{n} 人正在浏览本站",
    textHint: "用 {n} 表示人数",
    empty: "无人在线时",
    hide: "隐藏",
    range: "时间范围",
    r30m: "30 分钟",
    r24h: "24 小时",
    today: "今天",
    d7: "近 7 天",
    d30: "近 30 天",
    d90: "近 90 天",
    year: "今年",
    y1: "过去一年",
    w26: "过去 26 周",
    count: "统计",
    views: "浏览量",
    visitors: "访客",
    ranking: "排行",
    top4: "前 4 名",
    noRanking: "不显示",
    metrics: "要公开的数据",
    orders: "订单",
    revenue: "收入",
    conversion: "转化率",
    types: "要显示的动态",
    purchase: "购买",
    total: "过去 24 小时汇总",
    goal: "完成目标",
    pageview: "有人正在浏览的页面",
    city: "显示城市",
    cityHint: "例如“上海的顾客”；关闭后只显示“有顾客”",
    mainMetric: "核心指标",
    highlights: "亮点",
    hCity: "访客最多的城市",
    hSource: "增长最快的来源",
    hHour: "高峰时段",
    hPage: "浏览最多的页面",
    cell: "每格统计",
    visits: "访问",
  },
  en: {
    scope: "Count",
    scopeSite: "Whole site",
    scopePage: "This page",
    text: "Text",
    textPlaceholder: "{n} people are viewing this site",
    textHint: "{n} stands for the number",
    empty: "When nobody is there",
    hide: "Hide",
    range: "Range",
    r30m: "30 minutes",
    r24h: "24 hours",
    today: "Today",
    d7: "Last 7 days",
    d30: "Last 30 days",
    d90: "Last 90 days",
    year: "This year",
    y1: "Past year",
    w26: "Past 26 weeks",
    count: "Count",
    views: "Pageviews",
    visitors: "Visitors",
    ranking: "Ranking",
    top4: "Top 4",
    noRanking: "Hide",
    metrics: "Numbers to show",
    orders: "Orders",
    revenue: "Revenue",
    conversion: "Conversion",
    types: "Activity to show",
    purchase: "Purchases",
    total: "24-hour totals",
    goal: "Goals",
    pageview: "Pages being viewed",
    city: "Show the city",
    cityHint: "Like “Someone in London bought…”; when off, “A customer bought…”",
    mainMetric: "Main number",
    highlights: "Highlights",
    hCity: "Top city",
    hSource: "Fastest-growing source",
    hHour: "Busiest hour",
    hPage: "Top page",
    cell: "Each cell counts",
    visits: "Visits",
  },
});

function Row({ label, hint, children }: { readonly label: string; readonly hint?: string | undefined; readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-[112px_minmax(0,1fr)] items-start gap-3.5 border-t border-line-2 py-3 first:border-t-0">
      <div className="pt-1.5 text-13 text-mute">{label}</div>
      <div className="min-w-0">
        <div className="flex min-h-8 flex-wrap items-center gap-2">{children}</div>
        {hint ? <div className="mt-1 text-12 text-mute-2">{hint}</div> : null}
      </div>
    </div>
  );
}

function Checks<V extends string>({ values, picked, labels, columns, onChange }: { readonly values: readonly V[]; readonly picked: readonly V[]; readonly labels: Readonly<Record<V, string>>; readonly columns: number; readonly onChange: (next: V[]) => void }) {
  return (
    <div className="grid w-full gap-x-4 gap-y-2.5" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {values.map((value) => {
        const on = picked.includes(value);
        return (
          <label key={value} className="flex min-w-0 cursor-pointer items-center gap-2 text-13 text-ink-2">
            <Checkbox
              checked={on}
              // At least one stays picked: a widget with nothing to show is not a widget.
              disabled={on && picked.length === 1}
              onChange={(checked) => onChange(checked ? [...picked, value] : picked.filter((item) => item !== value))}
            />
            <span className="truncate">{labels[value]}</span>
          </label>
        );
      })}
    </div>
  );
}

/**
 * A widget's options as rows. `variant` drops what a share card cannot use (where it sits, the
 * sentence on the site, hiding it) and narrows checkbox grids to the share dialog's width.
 */
export function WidgetOptions({ spec, onChange, variant }: { readonly spec: WidgetSpec; readonly onChange: (spec: WidgetSpec) => void; readonly variant: "embed" | "share" }) {
  const columns = variant === "embed" ? 3 : 2;
  switch (spec.kind) {
    case "online": {
      const { options } = spec;
      if (variant === "share") return null;
      const set = (next: Partial<typeof options>) => onChange({ kind: "online", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("scope")}>
            <Segmented label={m("scope")} value={options.scope} onChange={(scope) => set({ scope })} options={[{ value: "site", label: m("scopeSite") }, { value: "page", label: m("scopePage") }]} />
          </Row>
          <Row label={m("text")} hint={m("textHint")}>
            <Input value={options.text} placeholder={m("textPlaceholder")} maxLength={60} onChange={(event) => set({ text: event.target.value })} className="w-full max-w-[280px]" />
          </Row>
          <Row label={m("empty")}>
            <label className="flex cursor-pointer items-center gap-2 text-13 text-ink-2">
              <Checkbox checked={options.hideWhenEmpty} onChange={(hideWhenEmpty) => set({ hideWhenEmpty })} />
              {m("hide")}
            </label>
          </Row>
        </>
      );
    }
    case "pulse": {
      const { options } = spec;
      const set = (next: Partial<typeof options>) => onChange({ kind: "pulse", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("range")}>
            <Segmented label={m("range")} value={options.range} onChange={(range) => set({ range })} options={[{ value: "30m", label: m("r30m") }, { value: "24h", label: m("r24h") }]} />
          </Row>
          <Row label={m("count")}>
            <Segmented label={m("count")} value={options.metric} onChange={(metric) => set({ metric })} options={[{ value: "views", label: m("views") }, { value: "visitors", label: m("visitors") }]} />
          </Row>
        </>
      );
    }
    case "map": {
      const { options } = spec;
      const set = (next: Partial<typeof options>) => onChange({ kind: "map", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("range")}>
            <Segmented label={m("range")} value={options.range} onChange={(range) => set({ range })} options={[{ value: "today", label: m("today") }, { value: "7d", label: m("d7") }, { value: "30d", label: m("d30") }]} />
          </Row>
          <Row label={m("ranking")}>
            <Segmented label={m("ranking")} value={options.ranking ? "on" : "off"} onChange={(value) => set({ ranking: value === "on" })} options={[{ value: "on", label: m("top4") }, { value: "off", label: m("noRanking") }]} />
          </Row>
        </>
      );
    }
    case "dashboard": {
      const { options } = spec;
      const set = (next: Partial<typeof options>) => onChange({ kind: "dashboard", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("range")}>
            <Segmented label={m("range")} value={options.range} onChange={(range) => set({ range })} options={[{ value: "7d", label: m("d7") }, { value: "30d", label: m("d30") }, { value: "90d", label: m("d90") }]} />
          </Row>
          <Row label={m("metrics")}>
            <Checks
              values={DASHBOARD_METRICS}
              picked={options.metrics}
              columns={columns}
              labels={{ visitors: m("visitors"), orders: m("orders"), revenue: m("revenue"), conversion: m("conversion"), pageviews: m("views") }}
              onChange={(metrics) => set({ metrics: DASHBOARD_METRICS.filter((metric) => metrics.includes(metric)) })}
            />
          </Row>
        </>
      );
    }
    case "feed": {
      const { options } = spec;
      const set = (next: Partial<typeof options>) => onChange({ kind: "feed", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("types")}>
            <Checks
              values={FEED_TYPES}
              picked={options.types}
              columns={columns}
              labels={{ purchase: m("purchase"), total: m("total"), goal: m("goal"), pageview: m("pageview") }}
              onChange={(types) => set({ types: FEED_TYPES.filter((type) => types.includes(type)) })}
            />
          </Row>
          <Row label={m("city")} hint={m("cityHint")}>
            <Switch label={m("city")} checked={options.city} onChange={(city) => set({ city })} />
          </Row>
        </>
      );
    }
    case "summary": {
      const { options } = spec;
      const set = (next: Partial<typeof options>) => onChange({ kind: "summary", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("range")}>
            <Segmented label={m("range")} value={options.range} onChange={(range) => set({ range })} options={[{ value: "7d", label: m("d7") }, { value: "30d", label: m("d30") }, { value: "year", label: m("year") }]} />
          </Row>
          <Row label={m("mainMetric")}>
            <Segmented label={m("mainMetric")} value={options.metric} onChange={(metric) => set({ metric })} options={[{ value: "visitors", label: m("visitors") }, { value: "pageviews", label: m("views") }, { value: "orders", label: m("orders") }]} />
          </Row>
          <Row label={m("highlights")}>
            <Checks
              values={SUMMARY_HIGHLIGHTS}
              picked={options.highlights}
              columns={2}
              labels={{ city: m("hCity"), source: m("hSource"), hour: m("hHour"), page: m("hPage") }}
              onChange={(highlights) => set({ highlights: SUMMARY_HIGHLIGHTS.filter((key) => highlights.includes(key)) })}
            />
          </Row>
        </>
      );
    }
    case "heatmap": {
      const { options } = spec;
      const set = (next: Partial<typeof options>) => onChange({ kind: "heatmap", options: { ...options, ...next } });
      return (
        <>
          <Row label={m("range")}>
            <Segmented label={m("range")} value={options.range} onChange={(range) => set({ range })} options={[{ value: "1y", label: m("y1") }, { value: "year", label: m("year") }, { value: "26w", label: m("w26") }]} />
          </Row>
          <Row label={m("cell")}>
            <Segmented label={m("cell")} value={options.metric} onChange={(metric) => set({ metric })} options={[{ value: "visits", label: m("visits") }, { value: "visitors", label: m("visitors") }, { value: "orders", label: m("orders") }]} />
          </Row>
        </>
      );
    }
  }
}
