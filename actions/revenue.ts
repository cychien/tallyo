import { ActionError } from "@parlor/core";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { defineMessages, requestLocale } from "../i18n/index.js";
import { platform } from "../platform/index.js";
import {
  type ConnectionRow,
  connectionsOf,
  connectPolar,
  connectTeachable,
  CredentialRefused,
  disconnect,
  type PolarEnvironment,
  type RevenueKit,
  teachableHeadCode,
  teachablePurchaseCode,
} from "../revenue/index.js";
import { revenueConnections, sites } from "../schema/index.js";
import { formatScope, siteIdSchema } from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";

const errors = defineMessages({
  "zh-TW": {
    unavailable: "這個環境還沒設定應用程式密鑰，無法串接金流。",
    polarInvalid: "Polar 不認得這組 token，可能貼錯、過期或已撤銷。",
    polarScope: "這組 token 少了權限。請在 Polar 重新建立，勾選 webhooks:write 和 organizations:read。",
    teachableInvalid: "Teachable 不認得這組 API key，或學校的方案不含 API（需要 Growth 以上）。",
  },
  "zh-CN": {
    unavailable: "当前环境尚未设置应用密钥，无法接入支付。",
    polarInvalid: "Polar 无法识别这个 token，可能粘贴有误、已过期或已撤销。",
    polarScope: "这个 token 缺少权限。请在 Polar 重新创建，并勾选 webhooks:write 和 organizations:read。",
    teachableInvalid: "Teachable 无法识别这个 API key，或学校的方案不包含 API（需要 Growth 及以上）。",
  },
  en: {
    unavailable: "The app secret isn't set here, so payments can't be connected.",
    polarInvalid: "Polar doesn't recognize this token. It may be mistyped, expired or revoked.",
    polarScope: "This token is missing permissions. Create it again in Polar with webhooks:write and organizations:read.",
    teachableInvalid: "Teachable doesn't recognize this API key, or the school's plan has no API (Growth and up).",
  },
});

const errorsFor = (ctx: { readonly request?: Request | undefined }) => errors.in(requestLocale(ctx.request));

export type RevenueConnectionStatus = "connected" | "revoked";

export interface PolarConnectionState {
  readonly status: RevenueConnectionStatus;
  readonly organization: string;
  readonly environment: PolarEnvironment;
  readonly connectedAt: string;
  readonly lastOrderAt: string | null;
}

export interface TeachableConnectionState {
  readonly status: RevenueConnectionStatus;
  readonly connectedAt: string;
  readonly lastOrderAt: string | null;
  /** The last read did not finish; it is tried again. */
  readonly lastError: string | null;
}

export interface RevenueConnections {
  /** The app can connect platforms. */
  readonly available: boolean;
  readonly polar: PolarConnectionState | null;
  readonly teachable: TeachableConnectionState | null;
  /** The lines a Growth-plan school pastes into Teachable's head code, with this site's snippet. */
  readonly teachableHeadCode: string;
  /** The lines a school below Growth (no API) pastes instead: purchases recorded from the confirmation page. */
  readonly teachablePurchaseCode: string;
}

function kitOf(ctx: SiteContext): RevenueKit {
  const kit = platform().revenue;
  if (!kit) throw new ActionError("internal", errorsFor(ctx)("unavailable"));
  return kit;
}

async function siteRef(ctx: SiteContext) {
  const scope = formatScope(ctx.org);
  const [row] = await ctx.db.select({ publicKey: sites.publicKey }).from(sites).where(and(eq(sites.id, ctx.site.id), eq(sites.scope, scope))).limit(1);
  return { id: ctx.site.id, scope, publicKey: row!.publicKey };
}

const iso = (date: Date | null) => (date ? date.toISOString() : null);
const statusOf = (row: ConnectionRow): RevenueConnectionStatus => (row.revokedAt ? "revoked" : "connected");

function polarState(row: ConnectionRow | undefined): PolarConnectionState | null {
  if (!row) return null;
  return {
    status: statusOf(row),
    organization: row.accountName,
    environment: (row.environment ?? "production") as PolarEnvironment,
    connectedAt: row.connectedAt.toISOString(),
    lastOrderAt: iso(row.lastOrderAt),
  };
}

function teachableState(row: ConnectionRow | undefined): TeachableConnectionState | null {
  if (!row) return null;
  return { status: statusOf(row), connectedAt: row.connectedAt.toISOString(), lastOrderAt: iso(row.lastOrderAt), lastError: row.lastError };
}

export const revenueActions = {
  getRevenueConnections: siteAction({
    description:
      "Which payment and course platforms send a site's orders to Tallyo as revenue: Polar (the organization, sandbox or production, " +
      "the last order received) and Teachable (the last order read). Each paid order becomes a `purchase` event with revenue, joined " +
      "to the visit that led to it. Also the head code a Teachable school pastes so its students' visits join their purchases, and, for " +
      "schools below the Growth plan (no API), the head code that records purchases from Teachable's purchase confirmation page instead.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    reads: [revenueConnections],
    run: async (_, ctx): Promise<RevenueConnections> => {
      const site = await siteRef(ctx);
      const rows = await connectionsOf(ctx.db, site);
      const snippet = `<script defer src="${platform().collectOrigin}/t.js" data-site="${site.publicKey}"></script>`;
      return {
        available: platform().revenue !== undefined,
        polar: polarState(rows.find((row) => row.provider === "polar")),
        teachable: teachableState(rows.find((row) => row.provider === "teachable")),
        teachableHeadCode: teachableHeadCode(snippet),
        teachablePurchaseCode: teachablePurchaseCode(snippet, ctx.site.currency),
      };
    },
  }),

  connectPolar: siteAction({
    description:
      "Connect a site to Polar with an Organization Access Token (Polar: Settings > Access Tokens, scopes webhooks:write and " +
      "organizations:read; sandbox tokens work too). Tallyo creates a webhook on that organization, and every paid order becomes the " +
      "site's revenue. Orders from the site's Polar checkout links join the visit that clicked them with no code; orders without one " +
      "join the buyer by email or by the customer's external id. Connecting again replaces the earlier link.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, token: z.string().trim().min(10).max(500) }),
    writes: [revenueConnections, sites],
    run: async ({ token }, ctx): Promise<PolarConnectionState> => {
      const kit = kitOf(ctx);
      if (ctx.access.caller.kind !== "member") throw new ActionError("forbidden", "Only a person signed in to the app can connect a platform.");
      try {
        return polarState(await connectPolar(ctx.db, kit, await siteRef(ctx), token, ctx.access.caller.userId, platform().now()))!;
      } catch (error) {
        if (error instanceof CredentialRefused) throw new ActionError("invalid_input", errorsFor(ctx)(error.reason === "invalid" ? "polarInvalid" : "polarScope"));
        throw error;
      }
    },
  }),

  connectTeachable: siteAction({
    description:
      "Connect a site to a Teachable school with its API key (Teachable: Settings > API, Growth plan and up). Tallyo reads the school's " +
      "paid transactions every few minutes, from the moment it connects (earlier orders are not brought in), and each becomes the " +
      "site's revenue. Paste the head code from " +
      "getRevenueConnections into Teachable so purchases join the student's visits. Connecting again replaces the earlier link.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, apiKey: z.string().trim().min(10).max(500) }),
    writes: [revenueConnections, sites],
    run: async ({ apiKey }, ctx): Promise<TeachableConnectionState> => {
      const kit = kitOf(ctx);
      if (ctx.access.caller.kind !== "member") throw new ActionError("forbidden", "Only a person signed in to the app can connect a platform.");
      try {
        return teachableState(await connectTeachable(ctx.db, kit, await siteRef(ctx), apiKey, ctx.access.caller.userId, platform().now()))!;
      } catch (error) {
        if (error instanceof CredentialRefused) throw new ActionError("invalid_input", errorsFor(ctx)("teachableInvalid"));
        throw error;
      }
    },
  }),

  disconnectRevenue: siteAction({
    description:
      "Disconnect a site from Polar or Teachable: no more orders arrive (Tallyo removes the webhook it created on Polar) and the " +
      "stored token is forgotten. Revenue already received stays.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, provider: z.enum(["polar", "teachable"]) }),
    writes: [revenueConnections, sites],
    confirm: true,
    run: async ({ provider }, ctx): Promise<{ readonly disconnected: boolean }> => ({
      disconnected: await disconnect(ctx.db, kitOf(ctx), await siteRef(ctx), provider),
    }),
  }),
};
