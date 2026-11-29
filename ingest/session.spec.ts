import { describe, expect, test } from "vitest";

import type { EdgeSiteConfig } from "./edge-config.js";
import type { TrackedEvent } from "./envelope.js";
import { fromBrowser } from "./normalize.js";
import { nextSession, pageTagsOf, type SessionState } from "./session.js";

const MINUTE = 60 * 1000;
const T0 = Date.UTC(2026, 10, 1, 2, 0, 0);

function ids() {
  let n = 0;
  return () => `s${++n}`;
}

const entry = (referrer: string, landing: string) => ({ referrer, landing });

function visit(steps: readonly { at: number; search?: string; referrer?: string }[]) {
  const newId = ids();
  let session: SessionState | undefined;
  return steps.map((step) => {
    const next = nextSession(session, step.at, pageTagsOf(step.search ?? ""), newId, entry(step.referrer ?? "", `/p${step.search ?? ""}`));
    session = next.session;
    return { id: next.session.id, isEntry: next.isEntry };
  });
}

describe("A6 session edges", () => {
  test("29:59 idle continues the session, 30:00 continues it, 30:01 starts a new one", () => {
    expect(visit([{ at: T0 }, { at: T0 + 29 * MINUTE + 59_000 }])).toEqual([
      { id: "s1", isEntry: true },
      { id: "s1", isEntry: false },
    ]);
    expect(visit([{ at: T0 }, { at: T0 + 30 * MINUTE }])).toEqual([
      { id: "s1", isEntry: true },
      { id: "s1", isEntry: false },
    ]);
    expect(visit([{ at: T0 }, { at: T0 + 30 * MINUTE + 1000 }])).toEqual([
      { id: "s1", isEntry: true },
      { id: "s2", isEntry: true },
    ]);
  });

  test("the 24 h cap starts a new session even with no idle gap", () => {
    const steps = Array.from({ length: 51 }, (_, i) => ({ at: T0 + i * 29 * MINUTE }));
    const result = visit(steps);
    expect(new Set(result.slice(0, 50).map((r) => r.id))).toEqual(new Set(["s1"]));
    expect(result[50]).toEqual({ id: "s2", isEntry: true });
  });

  test("a tracking link's id is a tag: another link starts a new session, the same one does not, a malformed id is ignored", () => {
    expect(
      visit([
        { at: T0, search: "?_tl=lnk_mia00001" },
        { at: T0 + MINUTE, search: "?_tl=lnk_mia00001" },
        { at: T0 + 2 * MINUTE, search: "?_tl=lnk_line0001" },
        { at: T0 + 3 * MINUTE, search: "?_tl=not-a-link" },
      ]),
    ).toEqual([
      { id: "s1", isEntry: true },
      { id: "s1", isEntry: false },
      { id: "s2", isEntry: true },
      { id: "s2", isEntry: false },
    ]);
    expect(pageTagsOf("?_tl=lnk_mia00001&utm_source=ig")).toMatchObject({ link: "lnk_mia00001", utmSource: "ig" });
    expect(pageTagsOf("?_tl=bad")).toBeUndefined();
  });

  test("a mid-visit utm or click-id change starts a new session; a reload of the same tagged URL does not", () => {
    expect(
      visit([
        { at: T0, search: "?utm_source=newsletter&utm_medium=email" },
        { at: T0 + MINUTE, search: "?utm_source=newsletter&utm_medium=email" },
        { at: T0 + 2 * MINUTE },
        { at: T0 + 3 * MINUTE, search: "?utm_source=fb&utm_medium=paid_social" },
        { at: T0 + 4 * MINUTE, search: "?gclid=abc" },
        { at: T0 + 5 * MINUTE, search: "?gclid=abc" },
        { at: T0 + 6 * MINUTE, search: "?gclid=xyz" },
      ]).map((r) => r.id),
    ).toEqual(["s1", "s1", "s1", "s2", "s3", "s3", "s4"]);
  });

  test("D51 a mid-visit bare external referrer does not start a session", () => {
    expect(
      visit([
        { at: T0, referrer: "https://www.google.com/" },
        { at: T0 + 5 * MINUTE, referrer: "https://news.example.org/post" },
      ]).map((r) => r.id),
    ).toEqual(["s1", "s1"]);
  });

  test("D40 a session crossing local midnight stays one session", () => {
    const beforeTaipeiMidnight = Date.UTC(2026, 10, 1, 15, 50, 0);
    expect(visit([{ at: beforeTaipeiMidnight }, { at: beforeTaipeiMidnight + 20 * MINUTE }]).map((r) => r.id)).toEqual([
      "s1",
      "s1",
    ]);
  });
});

const CONFIG: EdgeSiteConfig = {
  v: 1,
  chId: 7,
  currency: "TWD",
  collecting: true,
  excludedIps: [],
  excludedHostnames: [],
  unwantedReferrers: ["sso.example-idp.com"],
  ingestSecretHashes: [],
};

async function stampOf(referrer: string, landing: string, sessionEntry = true) {
  const envelope = await fromBrowser(
    {
      v: 1,
      site: "pk_abcdef",
      now: T0,
      events: [
        {
          id: "0190f1c2-0000-7000-8000-000000000001",
          ts: T0,
          name: "$pageview",
          url: `https://shop.example.com${landing}`,
          distinct_id: "anon-1",
          session_id: "0190f1c2-0000-7000-8000-0000000000aa",
          session_entry: sessionEntry,
          entry: entry(referrer, landing),
        },
      ],
    },
    CONFIG,
    new Date(T0),
    null,
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
  );
  return (envelope.events[0] as TrackedEvent).session;
}

describe("A22 payment gateways and login providers never become the source", () => {
  test.each([
    ["ECPay", "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5"],
    ["NewebPay", "https://core.newebpay.com/MPG/mpg_gateway"],
    ["NewebPay (spgateway)", "https://core.spgateway.com/MPG"],
    ["LINE Pay", "https://web-pay.line.me/web/payment/wait"],
    ["Stripe", "https://checkout.stripe.com/c/pay/cs_live_1"],
    ["Google login", "https://accounts.google.com/o/oauth2/v2/auth"],
    ["LINE login", "https://access.line.me/oauth2/v2.1/authorize"],
    ["Alipay", "https://excashier.alipay.com/standard/auth.htm"],
    ["WeChat Pay", "https://wx.tenpay.com/cgi-bin/mmpayweb-bin/checkmweb"],
    ["UnionPay", "https://gateway.95516.com/gateway/api/frontTransReq.do"],
    ["WeChat login", "https://open.weixin.qq.com/connect/qrconnect"],
    ["a site's own addition", "https://sso.example-idp.com/login"],
  ])("a session that starts on a return from %s is Direct with no referrer", async (_, referrer) => {
    const stamp = await stampOf(referrer, "/thank-you");
    expect(stamp).toMatchObject({ channel: "Direct", referrerDomain: "" });
  });

  test("a return mid-visit stays in the visit that the original source brought", () => {
    const result = visit([
      { at: T0, search: "?utm_source=facebook&utm_medium=paid_social" },
      { at: T0 + 2 * MINUTE },
      { at: T0 + 12 * MINUTE, referrer: "https://payment.ecpay.com.tw/Cashier" },
    ]);
    expect(result.map((r) => r.id)).toEqual(["s1", "s1", "s1"]);
  });

  test("LINE itself is still LINE: line.me is Organic Social while pay.line.me is a gateway", async () => {
    expect(await stampOf("https://line.me/R/", "/")).toMatchObject({ channel: "Organic Social", referrerDomain: "line.me" });
  });

  test("a referrer on the page's own host counts as none", async () => {
    expect(await stampOf("https://shop.example.com/cart", "/checkout")).toMatchObject({ channel: "Direct", referrerDomain: "" });
  });
});

describe("page titles", () => {
  test("a pageview keeps its page's title, cleaned; other events carry none", async () => {
    const event = (name: string, title: string) => ({
      id: `0190f1c2-0000-7000-8000-00000000${name === "$pageview" ? "0101" : "0102"}`,
      ts: T0,
      name,
      url: "https://shop.example.com/box",
      distinct_id: "anon-1",
      session_id: "0190f1c2-0000-7000-8000-0000000000aa",
      session_entry: false,
      entry: entry("", "/box"),
      title,
    });
    const envelope = await fromBrowser({ v: 1, site: "pk_abcdef", now: T0, events: [event("$pageview", "  冬季香氛禮盒\n| 小島 "), event("signup", "冬季香氛禮盒")] }, CONFIG, new Date(T0), null, "Mozilla/5.0");
    expect(envelope.events.map((tracked) => (tracked as TrackedEvent).title)).toEqual(["冬季香氛禮盒 | 小島", undefined]);
  });
});
