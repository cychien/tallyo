import type { Locale } from "../../../../i18n/index.js";
import { locale } from "../../../i18n/index.js";

type Label = string | Readonly<Record<Locale, string>>;

/** The built-in unwanted referrers by the service people know them as; one chip per service. */
const REFERRER_SERVICES: readonly (readonly [Label, readonly string[]])[] = [
  [{ "zh-TW": "綠界", "zh-CN": "绿界", en: "ECPay" }, ["ecpay.com.tw"]],
  [{ "zh-TW": "藍新", "zh-CN": "蓝新", en: "NewebPay" }, ["newebpay.com", "spgateway.com"]],
  ["LINE Pay", ["pay.line.me", "web-pay.line.me", "sandbox-web-pay.line.me"]],
  [{ "zh-TW": "街口", "zh-CN": "街口", en: "JKOPAY" }, ["jkopay.com"]],
  [{ "zh-TW": "統一金流", "zh-CN": "统一金流", en: "PAYUNi" }, ["payuni.com.tw"]],
  ["ezPay", ["ezpay.com.tw"]],
  [{ "zh-TW": "歐付寶", "zh-CN": "欧付宝", en: "O'Pay" }, ["opay.tw"]],
  ["TapPay", ["tappaysdk.com"]],
  [{ "zh-TW": "支付寶", "zh-CN": "支付宝", en: "Alipay" }, ["alipay.com"]],
  [{ "zh-TW": "微信支付", "zh-CN": "微信支付", en: "WeChat Pay" }, ["tenpay.com"]],
  [{ "zh-TW": "銀聯", "zh-CN": "银联", en: "UnionPay" }, ["95516.com", "unionpay.com"]],
  ["PayPal", ["paypal.com"]],
  ["Stripe", ["stripe.com"]],
  ["Adyen", ["adyen.com"]],
  [{ "zh-TW": "Google 登入", "zh-CN": "Google 登录", en: "Google sign-in" }, ["accounts.google.com"]],
  [{ "zh-TW": "LINE 登入", "zh-CN": "LINE 登录", en: "LINE sign-in" }, ["access.line.me"]],
  [{ "zh-TW": "Apple 登入", "zh-CN": "Apple 登录", en: "Apple sign-in" }, ["appleid.apple.com"]],
  [{ "zh-TW": "Microsoft 登入", "zh-CN": "Microsoft 登录", en: "Microsoft sign-in" }, ["login.microsoftonline.com", "login.live.com"]],
  [{ "zh-TW": "微信登入", "zh-CN": "微信登录", en: "WeChat sign-in" }, ["open.weixin.qq.com"]],
  [{ "zh-TW": "QQ 登入", "zh-CN": "QQ 登录", en: "QQ sign-in" }, ["graph.qq.com"]],
  ["Auth0", ["auth0.com"]],
];

export function referrerServices(builtIn: readonly string[]): readonly { readonly label: string; readonly hosts: readonly string[] }[] {
  const left = new Set(builtIn);
  const services: { label: string; hosts: string[] }[] = [];
  for (const [label, hosts] of REFERRER_SERVICES) {
    const present = hosts.filter((host) => left.has(host));
    if (present.length === 0) continue;
    for (const host of present) left.delete(host);
    services.push({ label: typeof label === "string" ? label : label[locale], hosts: present });
  }
  for (const host of left) services.push({ label: host, hosts: [host] });
  return services;
}
