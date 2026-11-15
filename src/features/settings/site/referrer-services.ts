import { locale } from "../../../i18n/index.js";

/** The built-in unwanted referrers by the service people know them as; one chip per service. */
const REFERRER_SERVICES: readonly (readonly [string, readonly string[]])[] = [
  [locale === "zh-TW" ? "綠界" : "ECPay", ["ecpay.com.tw"]],
  [locale === "zh-TW" ? "藍新" : "NewebPay", ["newebpay.com", "spgateway.com"]],
  ["LINE Pay", ["pay.line.me", "web-pay.line.me", "sandbox-web-pay.line.me"]],
  [locale === "zh-TW" ? "街口" : "JKOPAY", ["jkopay.com"]],
  [locale === "zh-TW" ? "統一金流" : "PAYUNi", ["payuni.com.tw"]],
  ["ezPay", ["ezpay.com.tw"]],
  [locale === "zh-TW" ? "歐付寶" : "O'Pay", ["opay.tw"]],
  ["TapPay", ["tappaysdk.com"]],
  ["PayPal", ["paypal.com"]],
  ["Stripe", ["stripe.com"]],
  ["Adyen", ["adyen.com"]],
  [locale === "zh-TW" ? "Google 登入" : "Google sign-in", ["accounts.google.com"]],
  [locale === "zh-TW" ? "LINE 登入" : "LINE sign-in", ["access.line.me"]],
  [locale === "zh-TW" ? "Apple 登入" : "Apple sign-in", ["appleid.apple.com"]],
  [locale === "zh-TW" ? "Microsoft 登入" : "Microsoft sign-in", ["login.microsoftonline.com", "login.live.com"]],
  ["Auth0", ["auth0.com"]],
];

export function referrerServices(builtIn: readonly string[]): readonly { readonly label: string; readonly hosts: readonly string[] }[] {
  const left = new Set(builtIn);
  const services: { label: string; hosts: string[] }[] = [];
  for (const [label, hosts] of REFERRER_SERVICES) {
    const present = hosts.filter((host) => left.has(host));
    if (present.length === 0) continue;
    for (const host of present) left.delete(host);
    services.push({ label, hosts: present });
  }
  for (const host of left) services.push({ label: host, hosts: [host] });
  return services;
}
