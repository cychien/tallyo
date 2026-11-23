import { HTML_LANG } from "../../../i18n/index.js";
import type { Locale } from "./i18n";
import { BILLING_CURRENCIES, PLAN_CARDS } from "./plans";

export function shareImagePath(locale: Locale): string {
  return locale === "zh-TW" ? "/og.png" : "/og-en.png";
}

/** Organization, WebSite and SoftwareApplication for the home page, priced from the plans the page shows. */
export function homeStructuredData({ site, url, description, locale }: { readonly site: URL; readonly url: URL; readonly description: string; readonly locale: Locale }): string {
  const organization = new URL("/#organization", site).href;
  const graph = [
    { "@type": "Organization", "@id": organization, name: "Tallyo", url: new URL("/", site).href, logo: new URL("/apple-touch-icon.png", site).href },
    { "@type": "WebSite", "@id": new URL("/#website", site).href, name: "Tallyo", url: new URL("/", site).href, publisher: { "@id": organization } },
    {
      "@type": "SoftwareApplication",
      name: "Tallyo",
      url: url.href,
      description,
      inLanguage: HTML_LANG[locale],
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      image: new URL(shareImagePath(locale), site).href,
      publisher: { "@id": organization },
      offers: BILLING_CURRENCIES.map((currency) => {
        const prices = PLAN_CARDS.map((plan) => plan.monthlyPrice[currency]);
        return { "@type": "AggregateOffer", priceCurrency: currency, lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length };
      }),
    },
  ];
  // `<` escaped so no value can close the script element it is written into.
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
