import { checkUiSpec, type UiSpec } from "@parlor/chat";
import { Chat } from "@parlor/client/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { chatUi } from "./chat-ui-catalog.js";
import { CHAT_UI } from "./chat-ui.js";

const revenueByChannel = {
  root: "card",
  elements: {
    card: { type: "Card", props: { title: "營收變化 · 依渠道" }, children: ["kpis", "bars"] },
    kpis: {
      type: "Metrics",
      props: {
        items: [
          { label: "營收", value: 231_000, format: "money", change: 0.315 },
          { label: "訪客", value: 18_420, change: 0.28 },
          { label: "付費轉換率", value: 0.0192, format: "percent", change: -0.015 },
        ],
      },
    },
    bars: {
      type: "ChangeBars",
      props: {
        format: "money",
        rows: [
          { label: "Paid Social", value: 55_400 },
          { label: "Paid Search", value: -10_100 },
        ],
      },
    },
  },
};

const text = (spec: UiSpec) =>
  renderToStaticMarkup(Chat.Ui({ spec, catalog: chatUi, components: CHAT_UI }))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("問 Tallyo's chat components", () => {
  it("accept a card of metrics and change bars, filling in the site's currency", () => {
    const check = checkUiSpec(chatUi, revenueByChannel);
    expect(check.ok && check.spec.elements.bars!.props).toEqual({
      format: "money",
      currency: "TWD",
      rows: [
        { label: "Paid Social", value: 55_400 },
        { label: "Paid Search", value: -10_100 },
      ],
    });
  });

  it("refuse a chart outside the catalog, naming the components there are", () => {
    expect(
      checkUiSpec(chatUi, { root: "pie", elements: { pie: { type: "Pie", props: {} } } }),
    ).toEqual({
      ok: false,
      issues: [{ element: "pie", message: 'Unknown type "Pie". Use one of: Card, Metrics, ChangeBars.' }],
    });
  });

  it("show signed money for each change and the headline with its rise", () => {
    expect(text(revenueByChannel as UiSpec)).toBe(
      "營收變化 · 依渠道 營收 NT$231,000 +31.5% 訪客 18,420 +28.0% 付費轉換率 1.9% −1.5% Paid Social +NT$55,400 Paid Search −NT$10,100",
    );
  });
});
