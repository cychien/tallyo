import type { WidgetKind } from "../../../embeds/types.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": { online: "即時在線", pulse: "即時心電圖", map: "光點地圖", dashboard: "公開儀表板", feed: "即時動態", summary: "近期摘要", heatmap: "流量草皮" },
  "zh-CN": { online: "实时在线", pulse: "实时心电图", map: "光点地图", dashboard: "公开仪表盘", feed: "实时动态", summary: "近期摘要", heatmap: "流量热力图" },
  en: { online: "Live visitors", pulse: "Live pulse", map: "Visitor map", dashboard: "Public dashboard", feed: "Live activity", summary: "Summary", heatmap: "Traffic heatmap" },
});

export function widgetName(kind: WidgetKind): string {
  return m(kind);
}
