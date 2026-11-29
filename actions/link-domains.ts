import { ActionError } from "@parlor/core";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { PLANS, requireLinkDomain } from "../billing/index.js";
import { defineMessages, requestLocale } from "../i18n/index.js";
import {
  addLinkDomain,
  CUSTOM_DOMAIN_TARGET,
  HostnameRefused,
  HostnamesUnavailable,
  hostnameHolder,
  LINK_DOMAIN_PENDING_DAYS,
  linkDomainOf,
  type LinkDomainView,
  parseLinkDomain,
  refreshLinkDomain,
  removeLinkDomain,
  SHORT_DOMAIN,
  viewOf,
} from "../links/index.js";
import { platform } from "../platform/index.js";
import { billingAccounts, linkDomains, sites } from "../schema/index.js";
import { formatScope, siteIdSchema } from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";

const errors = defineMessages({
  "zh-TW": {
    invalid: "請輸入網域，例如 go.example.com 或 example.com。",
    reserved: "這是 Tallyo 自己的網域，不能使用。",
    siteDomain: "這是網站本身的網域，指過來會讓網站打不開。請用另一個網域，或像 go.{domain} 這樣的子網域。",
    taken: "{hostname} 已經被另一個網站使用了。",
    hasOne: "這個網站已經設定了 {hostname}。請先移除它，再設定新的網域。",
    refused: "Cloudflare 無法接受這個網域：{reason}",
    unavailable: "目前無法設定自訂網域，請稍後再試，或聯絡我們。",
  },
  "zh-CN": {
    invalid: "请输入域名，例如 go.example.com 或 example.com。",
    reserved: "这是 Tallyo 自己的域名，不能使用。",
    siteDomain: "这是网站本身的域名，指向这里会导致网站无法访问。请换一个域名，或使用 go.{domain} 这样的子域名。",
    taken: "{hostname} 已被其他网站使用。",
    hasOne: "这个网站已经设置了 {hostname}。请先移除它，再设置新的域名。",
    refused: "Cloudflare 无法接受这个域名：{reason}",
    unavailable: "暂时无法设置自定义域名，请稍后再试，或联系我们。",
  },
  en: {
    invalid: "Enter a domain, such as go.example.com or example.com.",
    reserved: "This is one of Tallyo's own domains and can't be used.",
    siteDomain: "This is the site's own domain: pointing it here would take the site offline. Use another domain, or a subdomain such as go.{domain}.",
    taken: "{hostname} is already used by another site.",
    hasOne: "This site already uses {hostname}. Remove it before setting a new domain.",
    refused: "Cloudflare can't accept this domain: {reason}",
    unavailable: "Custom domains can't be set right now. Try again later, or contact us.",
  },
});

const errorsFor = (ctx: { readonly request?: Request | undefined }) => errors.in(requestLocale(ctx.request));

export interface LinkDomainState {
  /** The site's own short-link domain, or null when it has none. */
  readonly domain: LinkDomainView | null;
  /** Whether the org's plan includes a custom short-link domain (Growth and larger, and the trial). */
  readonly available: boolean;
  readonly planLabel: string;
  /** What a domain's CNAME or ALIAS record points at. */
  readonly target: string;
}

async function stateOf(ctx: SiteContext): Promise<LinkDomainState> {
  const [row, [account]] = await Promise.all([
    linkDomainOf(ctx.db, ctx.site.id),
    ctx.db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, formatScope(ctx.org))).limit(1),
  ]);
  const plan = account ? PLANS[account.planId] : undefined;
  return { domain: row ? viewOf(row) : null, available: plan?.linkDomain ?? false, planLabel: plan?.label ?? "", target: CUSTOM_DOMAIN_TARGET };
}

async function requireDomain(ctx: SiteContext) {
  const row = await linkDomainOf(ctx.db, ctx.site.id);
  if (!row) throw new ActionError("not_found", "This site has no custom short-link domain.");
  return row;
}

export const linkDomainActions = {
  getLinkDomain: siteAction({
    description:
      `The site's own short-link domain, if it has one: its hostname, status (pending until its DNS points at ${CUSTOM_DOMAIN_TARGET}, its ownership TXT record is seen and the certificate is issued, then active; ` +
      `moved when its DNS stopped pointing here; failed when Cloudflare refused it), whether the TXT record was seen, Cloudflare's problem text, the DNS records to add, ` +
      `and when it is released unless it turns active first (${LINK_DOMAIN_PENDING_DAYS} days after it was set). ` +
      `Once active, short links read <domain>/<code>; ${SHORT_DOMAIN}/<site code>/<code> keeps working beside it. \`available\` says whether the plan includes it.`,
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [linkDomains, billingAccounts],
    run: (_input, ctx): Promise<LinkDomainState> => stateOf(ctx),
  }),

  setLinkDomain: siteAction({
    description:
      `Give the site its own short-link domain (one per site; Growth and larger plans, and the trial): a subdomain such as go.brand.com, which points at ${CUSTOM_DOMAIN_TARGET} with a CNAME, ` +
      `or an apex such as brand.com, which needs an ALIAS, ANAME or flattened CNAME to it; either also needs a TXT record, new for every registration, that proves ownership. ` +
      `Returns the DNS records to add; it turns active by itself within minutes of both being in place, and is released if it has not within ${LINK_DOMAIN_PENDING_DAYS} days. Moving to a plan without it removes the domain.`,
    role: "admin",
    input: z.object({ siteId: siteIdSchema, hostname: z.string().trim().min(1).max(260).describe("The domain, e.g. `go.brand.com` or `brand.com`") }),
    writes: [linkDomains],
    run: async ({ hostname: input }, ctx): Promise<LinkDomainState> => {
      const scope = formatScope(ctx.org);
      await requireLinkDomain(ctx.db, scope);
      const t = errorsFor(ctx);
      const parsed = parseLinkDomain(input, ctx.site.domain, { ownSite: await isTallyosOwnSite(ctx) });
      if ("problem" in parsed) throw new ActionError("invalid_input", t(parsed.problem, { domain: ctx.site.domain.replace(/^www\./, "") }));
      const existing = await linkDomainOf(ctx.db, ctx.site.id);
      if (existing?.hostname === parsed.hostname) return stateOf(ctx);
      if (existing) throw new ActionError("invalid_input", t("hasOne", { hostname: existing.hostname }));
      const holder = await hostnameHolder(ctx.db, parsed.hostname);
      if (holder) throw new ActionError("invalid_input", t("taken", { hostname: parsed.hostname }));
      try {
        await addLinkDomain(ctx.db, platform(), { scope, siteId: ctx.site.id }, parsed.hostname, ctx.signal);
      } catch (error) {
        if (error instanceof HostnameRefused) throw new ActionError("invalid_input", t("refused", { reason: error.message }));
        if (error instanceof HostnamesUnavailable) {
          console.error(JSON.stringify({ event: "link_domain_unavailable", hostname: parsed.hostname, error: error.message }));
          throw new ActionError("internal", t("unavailable"));
        }
        throw error;
      }
      return stateOf(ctx);
    },
  }),

  checkLinkDomain: siteAction({
    description: "Check the site's short-link domain now (Cloudflare's status and the ownership TXT record), rather than waiting for the next automatic check.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    writes: [linkDomains],
    run: async (_input, ctx): Promise<LinkDomainState> => {
      await refreshLinkDomain(ctx.db, platform(), await requireDomain(ctx), ctx.signal);
      return stateOf(ctx);
    },
  }),

  removeLinkDomain: siteAction({
    description: `Remove the site's own short-link domain. Short links shared with it stop working; their ${SHORT_DOMAIN} URLs keep working.`,
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    writes: [linkDomains],
    run: async (_input, ctx): Promise<LinkDomainState> => {
      await removeLinkDomain(ctx.db, platform(), await requireDomain(ctx), ctx.signal);
      return stateOf(ctx);
    },
  }),
};

/** The site Tallyo tracks itself on (SELF_TRACKING_KEY), which alone may put its short links on Tallyo's main domain. */
async function isTallyosOwnSite(ctx: SiteContext): Promise<boolean> {
  const own = platform().selfTracking.site;
  if (!own) return false;
  const [row] = await ctx.db.select({ publicKey: sites.publicKey }).from(sites).where(eq(sites.id, ctx.site.id));
  return row?.publicKey === own;
}
