/** The built-in unwanted referrers by the service people know them as; one chip per service. */
const REFERRER_SERVICES: readonly (readonly [string, readonly string[]])[] = [
  ["綠界", ["ecpay.com.tw"]],
  ["藍新", ["newebpay.com", "spgateway.com"]],
  ["LINE Pay", ["pay.line.me", "web-pay.line.me", "sandbox-web-pay.line.me"]],
  ["街口", ["jkopay.com"]],
  ["統一金流", ["payuni.com.tw"]],
  ["ezPay", ["ezpay.com.tw"]],
  ["歐付寶", ["opay.tw"]],
  ["TapPay", ["tappaysdk.com"]],
  ["PayPal", ["paypal.com"]],
  ["Stripe", ["stripe.com"]],
  ["Adyen", ["adyen.com"]],
  ["Google 登入", ["accounts.google.com"]],
  ["LINE 登入", ["access.line.me"]],
  ["Apple 登入", ["appleid.apple.com"]],
  ["Microsoft 登入", ["login.microsoftonline.com", "login.live.com"]],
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
