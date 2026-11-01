import { z } from "zod";

import { CURRENCIES, type Currency, UNWANTED_REFERRERS } from "../ingest/index.js";
import { sites } from "../schema/index.js";
import { type GoalId, goalIdSchema, type SiteId, siteIdSchema } from "../tenancy/index.js";
import { orgAction, siteAction } from "./define.js";

export interface SiteSummary {
  readonly id: SiteId;
  readonly name: string;
  readonly domain: string;
  readonly timezone: string;
  readonly currency: Currency;
  readonly publicKey: string;
  /** False when the org's plan stopped collection (over quota, trial ended, no plan). */
  readonly collecting: boolean;
}

export interface SiteDetail extends SiteSummary {
  readonly excludedIps: readonly string[];
  readonly excludedHostnames: readonly string[];
  /**
   * D51: referrers that never count as a source. `builtIn` (payment gateways, login providers)
   * always applies; `added` is the site's own list, usually empty.
   */
  readonly unwantedReferrers: { readonly builtIn: readonly string[]; readonly added: readonly string[] };
  readonly pinnedGoals: readonly GoalId[];
  /** The script tag to paste, and the same-origin proxy variant for ad blockers (D26). */
  readonly install: { readonly snippet: string; readonly proxySnippet: string };
  readonly serverApi: { readonly endpoint: string; readonly hasKey: boolean };
}

const timezone = z
  .string()
  .refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz), "Unknown IANA timezone");
const cidr = z.string().max(64).describe("An IP or CIDR block, v4 or v6");
const hostname = z.string().max(253);

const settings = {
  name: z.string().trim().min(1).max(80),
  domain: hostname,
  timezone,
  excludedIps: z.array(cidr).max(100),
  excludedHostnames: z.array(hostname).max(100),
  unwantedReferrers: z
    .array(hostname)
    .max(100)
    .describe("Hosts (and their subdomains) whose visits never count as a source, added to the built-in gateways and logins"),
};

export const siteActions = {
  listSites: orgAction({
    description: "List the sites of the current organization.",
    role: "viewer",
    input: z.object({}),
    reads: [sites],
    run: async (_input, ctx): Promise<readonly SiteSummary[]> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  getSite: siteAction({
    description: "A site's settings, install snippet and server API endpoint.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [sites],
    run: async (_input, ctx): Promise<SiteDetail> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  createSite: orgAction({
    description:
      "Add a site. Its reporting currency is fixed once created (D12); the timezone can change later.",
    role: "admin",
    input: z.object({
      name: settings.name,
      domain: settings.domain,
      timezone: settings.timezone.default("Asia/Taipei"),
      currency: z.enum(CURRENCIES).default("TWD"),
    }),
    writes: [sites],
    run: async (_input, ctx): Promise<SiteDetail> => {
      // TODO: insert (ch_id from the serial); after commit: edge.publishOrg so the collector
      // accepts the site's events within KV's ~60 s.
      void ctx;
      throw new Error("not implemented");
    },
  }),

  updateSite: siteAction({
    description:
      "Change a site's name, domain, timezone, excluded IPs and hostnames (D25), or the referrers " +
      "that never count as a source (D51; payment gateways and login providers are built in).",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      name: settings.name.optional(),
      domain: settings.domain.optional(),
      timezone: settings.timezone.optional(),
      excludedIps: settings.excludedIps.optional(),
      excludedHostnames: settings.excludedHostnames.optional(),
      unwantedReferrers: settings.unwantedReferrers.optional(),
    }),
    writes: [sites],
    run: async (_input, ctx): Promise<SiteDetail> => {
      // TODO: update; after commit: edge.publishOrg so the collector follows within KV's ~60 s.
      // SiteDetail.unwantedReferrers = { builtIn: UNWANTED_REFERRERS, added: row.unwantedReferrers }
      void ctx;
      void UNWANTED_REFERRERS;
      throw new Error("not implemented");
    },
  }),

  pinGoals: siteAction({
    description: "Choose up to three goals, in order, for the site's overview (D9).",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, goalIds: z.array(goalIdSchema).max(3) }),
    writes: [sites],
    run: async (_input, ctx): Promise<SiteDetail> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  rotateIngestKey: siteAction({
    description:
      "Create a new server ingest key for the site, shown once. The previous key keeps working " +
      "until the next rotation, so servers can switch without losing events.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    writes: [sites],
    confirm: true,
    run: async (_input, ctx): Promise<{ readonly key: string }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),

  deleteSite: siteAction({
    description:
      "Delete a site: collection stops within a minute and its reports, goals and dashboards go. " +
      "Its analytics data is dropped by the retention job.",
    role: "owner",
    input: z.object({ siteId: siteIdSchema }),
    writes: [sites],
    confirm: true,
    run: async (_input, ctx): Promise<{ readonly deleted: SiteId }> => {
      void ctx;
      throw new Error("not implemented");
    },
  }),
};
