/** Where a visitor reads from, as far as the page cares: Taiwan, where a consultation happens on LINE, or anywhere else. */
export type Market = "tw" | "global";

export const MARKETS: readonly Market[] = ["tw", "global"];

export function marketOf(request: Request | undefined): Market {
  const cf = (request as { readonly cf?: { readonly country?: unknown } } | undefined)?.cf;
  return (cf?.country ?? request?.headers.get("cf-ipcountry")) === "TW" ? "tw" : "global";
}

/** Shows only the elements marked `data-for-market` with the market `data-market` on <html> names. */
export const SHOW_ONE_MARKET = `${MARKETS.map((market) => `html:not([data-market="${market}"]) [data-for-market="${market}"]`).join(",")}{display:none!important}`;
