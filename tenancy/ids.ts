import { z } from "zod";

declare const entity: unique symbol;

/** An id of one entity kind. Only boundary code names a string as an id: a row, a parsed input. */
export type EntityId<K extends string> = string & { readonly [entity]: K };

export type OrgId = EntityId<"org">;
export type SiteId = EntityId<"site">;
export type GoalId = EntityId<"goal">;
export type ReportId = EntityId<"report">;
export type DashboardId = EntityId<"dashboard">;
export type ApiKeyId = EntityId<"key">;
export type InvitationId = EntityId<"invitation">;
export type LinkId = EntityId<"link">;
export type ExperimentId = EntityId<"experiment">;
export type RevenueConnectionId = EntityId<"revenue">;
export type EmbedId = EntityId<"embed">;
export type ShareId = EntityId<"share">;

/**
 * The site's key in ClickHouse. Never leaves the server: the public API speaks `SiteId`,
 * the script speaks the site's public key.
 */
export type ChSiteId = number & { readonly [entity]: "ch_site" };

const PREFIX = {
  org: "org_",
  site: "site_",
  goal: "goal_",
  report: "rep_",
  dashboard: "dash_",
  key: "key_",
  invitation: "inv_",
  link: "lnk_",
  experiment: "exp_",
  revenue: "rev_",
  embed: "emb_",
  share: "shr_",
} as const;

type Kind = keyof typeof PREFIX;

function idSchema<K extends Kind>(kind: K) {
  return z
    .string()
    .regex(new RegExp(`^${PREFIX[kind]}[A-Za-z0-9]{6,32}$`), `Expected a ${kind} id`)
    .transform((value) => value as EntityId<K>);
}

export const orgIdSchema = idSchema("org");
export const siteIdSchema = idSchema("site");
export const goalIdSchema = idSchema("goal");
export const reportIdSchema = idSchema("report");
export const dashboardIdSchema = idSchema("dashboard");
export const apiKeyIdSchema = idSchema("key");
export const linkIdSchema = idSchema("link");
export const experimentIdSchema = idSchema("experiment");
export const embedIdSchema = idSchema("embed");
export const shareIdSchema = idSchema("share");

export function newId<K extends Kind>(kind: K): EntityId<K> {
  return (PREFIX[kind] + randomBase62(16)) as EntityId<K>;
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Uniform base62 characters from Web Crypto (rejection sampling, no modulo bias). */
export function randomBase62(length: number): string {
  let out = "";
  while (out.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
    for (const byte of bytes) {
      if (byte < 248 && out.length < length) out += BASE62[byte % 62];
    }
  }
  return out;
}

/** For rows read from the database, whose ids were validated when written. */
export function asEntityId<K extends Kind>(_kind: K, value: string): EntityId<K> {
  return value as EntityId<K>;
}
