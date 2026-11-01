import type { AttributionModel, DimensionName, MetricName } from "../../analytics/index.js";

/**
 * Every catalog dimension, metric and attribution model must have a label: adding one without it
 * fails to compile.
 */
type CatalogLabels = Record<
  `dimension.${DimensionName}` | `metric.${MetricName}` | `attribution.${AttributionModel}`,
  string
>;

export const zhTW = {
  "app.name": "Tallyo",
  "sites.title": "網站",
  "sites.empty": "還沒有網站。新增一個，貼上安裝碼就開始收集。",
  "sites.add": "新增網站",
  "orgs.create": "建立組織",
  "overview.title": "總覽",
  "overview.channels": "管道排行",
  "billing.stopped": "已超過方案上限，資料收集已暫停。報表仍可查看。",
  "metric.visitors": "訪客",
  "metric.sessions": "工作階段",
  "metric.pageviews": "瀏覽量",
  "metric.orders": "訂單",
  "metric.revenue": "營收",
  "metric.paying_visitors": "付費訪客",
  "metric.revenue_rate": "付費轉換率",
  "metric.revenue_per_visitor": "每位訪客營收",
  "dimension.channel": "管道",
  "dimension.referrer": "來源網域",
  "dimension.utm_source": "utm_source",
  "dimension.utm_medium": "utm_medium",
  "dimension.campaign": "活動",
  "dimension.utm_content": "utm_content",
  "dimension.utm_term": "utm_term",
  "dimension.search_keyword": "搜尋關鍵字",
  "dimension.landing_page": "到達頁",
  "dimension.country": "國家",
  "dimension.region": "地區",
  "dimension.city": "城市",
  "dimension.page": "頁面",
  "dimension.event": "事件",
  "dimension.hostname": "主機名稱",
  // D49: the model is named on every number; these two names are the product owner's.
  "attribution.converting_session": "本次造訪來源",
  "attribution.first_touch": "最初帶來的來源",
  "attribution.last_non_direct": "最近一次非直接來源",
  "attribution.lookback": "每筆轉換往前回溯 {days} 天",
  "attribution.direct_share":
    "{onlyDirect} 的轉換在前 {days} 天內只有直接造訪；{fromEarlierSource} 發生在直接造訪中，歸給了更早的來源",
  "settings.unwanted_referrers": "不算來源的網域",
  "settings.unwanted_referrers.help":
    "從這些網域回到網站的造訪不會成為來源。金流與登入服務（綠界、藍新、LINE Pay、街口、PayPal、Stripe、Google 與 LINE 登入等）已內建，不必再加。",
} as const satisfies CatalogLabels & Record<string, string>;
