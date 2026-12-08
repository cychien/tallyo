import type { ClickHouseHttp } from "../clickhouse/http.js";
import type { Database } from "@parlor/data";

import type { Platform } from "../platform/index.js";
import { sites } from "../schema/index.js";
import { formatScope, type OrgId } from "../tenancy/index.js";
import { REVIEW_STORE } from "./reviewer.js";

export interface SeedContext {
  readonly db: Database;
  readonly platform: Platform;
  /** ClickHouse as the pipeline writes events. */
  readonly pipeline: ClickHouseHttp;
  readonly reviewerId: string;
  readonly now: Date;
}

/**
 * The data one feature needs to show anything, beyond the base seed, and the page that shows it.
 * The preview seeds every scenario on each cold start and photographs each page, so `name` is
 * unique and `path` is a fixed same-origin path; `.preview/app.json` lists the same pairs.
 */
export interface Scenario {
  readonly name: string;
  readonly path: string;
  seed(context: SeedContext): Promise<void>;
}

const ARCHIVED_SITE_ID = "site_previewarchived";

export const SCENARIOS: readonly Scenario[] = [
  {
    name: "archived-site",
    path: "/settings/archived",
    seed: async ({ db, now }) => {
      await db.insert(sites).values({
        id: ARCHIVED_SITE_ID,
        scope: formatScope({ kind: "org", orgId: REVIEW_STORE.orgId as OrgId }),
        publicKey: "pk_previewarchived",
        name: "Mori Pop-up",
        domain: "popup.example.com",
        timezone: REVIEW_STORE.timezone,
        currency: REVIEW_STORE.currency,
        archivedAt: new Date(now.getTime() - 9 * 86_400_000),
      });
    },
  },
];
