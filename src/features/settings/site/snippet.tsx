import type { ReactNode } from "react";

import { CODE } from "../../../components/ui/feedback.js";
import { locale, messages } from "../../../i18n/index.js";

const m = messages({
  "zh-TW": {
    afterSignIn: "登入後",
    afterSignUp: "註冊成功時：算進帶來這次註冊的造訪",
    webhook: "金流通知：帶回結帳時存下的 tallyo.browser(request)",
  },
  "zh-CN": {
    afterSignIn: "登录后",
    afterSignUp: "注册成功时：归因到带来这次注册的访问",
    webhook: "支付回调：传回结账时保存的 tallyo.browser(request)",
  },
  en: {
    afterSignIn: "after sign-in",
    afterSignUp: "After sign-up: credited to the visit that led to it",
    webhook: "Payment webhook: pass back the tallyo.browser(request) saved at checkout",
  },
});

/** An order the reader would recognize: a price and currency of their own market. */
const SAMPLE_ORDER = { "zh-TW": { amount: 1990, currency: "TWD" }, "zh-CN": { amount: 199, currency: "CNY" }, en: { amount: 49, currency: "USD" } }[locale];

export const EVENTS_SNIPPET = `tallyo.track("signup", { plan: "pro" });
tallyo.revenue({ orderId: "A-1001", amount: ${SAMPLE_ORDER.amount}, currency: "${SAMPLE_ORDER.currency}" });
tallyo.identify("user_42"); // ${m("afterSignIn")}`;

export function EventsSnippet() {
  const call = (name: string) => <span className={CODE.tag}>{name}</span>;
  const value = (text: string) => <span className={CODE.attr}>{text}</span>;
  return (
    <>
      tallyo.{call("track")}({value('"signup"')}, {"{"} plan: {value('"pro"')} {"}"});{"\n"}
      tallyo.{call("revenue")}({"{"} orderId: {value('"A-1001"')}, amount: {value(String(SAMPLE_ORDER.amount))}, currency: {value(`"${SAMPLE_ORDER.currency}"`)} {"}"});{"\n"}
      tallyo.{call("identify")}({value('"user_42"')}); <span className={CODE.comment}>// {m("afterSignIn")}</span>
    </>
  );
}

export const SERVER_INSTALL = "npm install @tallyo/server";

export const SERVER_SNIPPET = `import { createTallyo } from "@tallyo/server";

const tallyo = createTallyo({ key: process.env.TALLYO_SERVER_KEY });

// ${m("afterSignUp")}
await tallyo.track({
  event: "signup",
  distinctId: user.id,
  browser: tallyo.browser(request),
});

// ${m("webhook")}
await tallyo.revenue({
  distinctId: user.id,
  orderId: "A-1001",
  amount: ${SAMPLE_ORDER.amount},
  currency: "${SAMPLE_ORDER.currency}",
  browser: order.tallyo,
});`;

const TOKENS = /(\/\/[^\n]*)|("[^"\n]*")|(\b\d+\b)|\.([A-Za-z]+)(?=\()|\b(createTallyo)(?=\()/g;

/** Colors comments, strings, numbers and calls, so the shown code is the copied code. */
export function ServerSnippet() {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const match of SERVER_SNIPPET.matchAll(TOKENS)) {
    const [text, comment, string, number, method, call] = match;
    parts.push(SERVER_SNIPPET.slice(at, match.index));
    const key = match.index;
    if (comment) parts.push(<span key={key} className={CODE.comment}>{comment}</span>);
    else if (string || number) parts.push(<span key={key} className={CODE.attr}>{text}</span>);
    else if (method) parts.push(".", <span key={key} className={CODE.tag}>{method}</span>);
    else if (call) parts.push(<span key={key} className={CODE.tag}>{call}</span>);
    at = match.index + text.length;
  }
  parts.push(SERVER_SNIPPET.slice(at));
  return <>{parts}</>;
}
