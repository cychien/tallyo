import { HTML_LANG } from "../../../i18n/index.js";
import type { Locale } from "./i18n";
import { BILLING_CURRENCIES, PLAN_CARDS } from "./plans";

const SHARE_IMAGES: Readonly<Record<Locale, string>> = { "zh-TW": "/og.png", "zh-CN": "/og-zh-cn.png", en: "/og-en.png" };

export function shareImagePath(locale: Locale): string {
  return SHARE_IMAGES[locale];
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

/** A blog post (BlogPosting) or a tutorial (Article), and its breadcrumb trail. */
export function articleStructuredData({ site, url, locale, headline, description, publishedAt, updatedAt, type, author, crumbs }: {
  readonly site: URL;
  readonly url: URL;
  readonly locale: Locale;
  readonly headline: string;
  readonly description: string;
  readonly publishedAt: Date;
  readonly updatedAt: Date;
  readonly type: "BlogPosting" | "Article";
  readonly author: { readonly name: string; readonly url: string };
  readonly crumbs: readonly { readonly name: string; readonly url: URL }[];
}): string {
  const organization = new URL("/#organization", site).href;
  const graph = [
    { "@type": "Organization", "@id": organization, name: "Tallyo", url: new URL("/", site).href, logo: new URL("/apple-touch-icon.png", site).href },
    {
      "@type": type,
      "@id": `${url.href}#article`,
      headline,
      description,
      inLanguage: HTML_LANG[locale],
      datePublished: publishedAt.toISOString(),
      dateModified: updatedAt.toISOString(),
      mainEntityOfPage: url.href,
      image: new URL(shareImagePath(locale), site).href,
      author: { "@type": "Person", name: author.name, url: author.url },
      publisher: { "@id": organization },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, name: crumb.name, item: crumb.url.href })),
    },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

/** CollectionPage listing a section's articles, and its breadcrumb trail. */
export function collectionStructuredData({ site, url, locale, name, description, items, crumbs }: {
  readonly site: URL;
  readonly url: URL;
  readonly locale: Locale;
  readonly name: string;
  readonly description: string;
  readonly items: readonly { readonly name: string; readonly url: URL }[];
  readonly crumbs: readonly { readonly name: string; readonly url: URL }[];
}): string {
  const organization = new URL("/#organization", site).href;
  const graph = [
    { "@type": "Organization", "@id": organization, name: "Tallyo", url: new URL("/", site).href, logo: new URL("/apple-touch-icon.png", site).href },
    {
      "@type": "CollectionPage",
      "@id": `${url.href}#page`,
      name,
      description,
      url: url.href,
      inLanguage: HTML_LANG[locale],
      publisher: { "@id": organization },
      mainEntity: {
        "@type": "ItemList",
        itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, url: item.url.href })),
      },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((crumb, index) => ({ "@type": "ListItem", position: index + 1, name: crumb.name, item: crumb.url.href })),
    },
  ];
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}
