import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import type { ClickHouseHttp } from "../clickhouse/http.js";
import type { Platform } from "../platform/index.js";
import { sites, visitorExclusions } from "../schema/index.js";

/**
 * ClickHouse's copy of the visitor exclusions (Postgres is the record): the exclude and restore
 * actions write it as they commit, and this sweep writes whatever they missed, so the copy follows
 * Postgres within a minute however a write failed. A person's latest version wins there.
 */
export async function syncExclusions(db: Database, platform: Platform): Promise<{ readonly written: number }> {
  const [wanted, held] = await Promise.all([
    db
      .select({ chId: sites.chId, personId: visitorExclusions.personId, excludedAt: visitorExclusions.excludedAt })
      .from(visitorExclusions)
      .innerJoin(sites, eq(sites.id, visitorExclusions.siteId)),
    platform.control.select<{ site_id: number; person_id: string; version: string; excluded: number }>(
      "SELECT site_id, toString(person_id) AS person_id, toString(version) AS version, excluded FROM visitor_exclusions FINAL",
      new Map(),
    ),
  ]);
  const want = new Map(wanted.map((row) => [`${row.chId}:${row.personId}`, { site_id: row.chId, person_id: row.personId, version: row.excludedAt.getTime() }]));
  const have = new Map(held.map((row) => [`${row.site_id}:${row.person_id}`, { version: Number(row.version), excluded: Number(row.excluded) === 1 }]));
  const now = platform.now().getTime();
  const writes = [
    ...[...want].filter(([key, row]) => !(have.get(key)?.excluded && have.get(key)?.version === row.version)).map(([, row]) => ({ ...row, excluded: 1 })),
    ...[...have]
      .filter(([key, row]) => row.excluded && !want.has(key))
      .map(([key, row]) => {
        const [site, person] = key.split(":");
        return { site_id: Number(site), person_id: person!, version: Math.max(now, row.version + 1), excluded: 0 };
      }),
  ];
  if (writes.length > 0) await platform.control.insert("visitor_exclusions", writes);
  return { written: writes.length };
}

/**
 * Each site's exclusions as the pipeline has applied them, in the form `resolveSite` derives from
 * Postgres: the md5 of `person@version,...` by person, "" for none, and "pending" while an
 * exclusion or restore has not taken effect in the rollups' corrections yet.
 */
export async function appliedExclusions(control: ClickHouseHttp): Promise<ReadonlyMap<number, string>> {
  const rows = await control.select<{ site_id: number; pending: string; excluded: string; digest: string }>(
    `SELECT e.site_id AS site_id, countIf(s.applied = 0) AS pending, countIf(e.excluded = 1) AS excluded,
       lower(hex(MD5(arrayStringConcat(arrayMap(x -> concat(toString(x.1), '@', toString(x.2)), arraySort(groupArrayIf((e.person_id, e.version), e.excluded = 1))), ',')))) AS digest
     FROM (SELECT site_id, person_id, version, excluded FROM visitor_exclusions FINAL) AS e
     LEFT JOIN (SELECT site_id, person_id, version, toUInt8(1) AS applied FROM exclusion_states GROUP BY site_id, person_id, version) AS s
       ON s.site_id = e.site_id AND s.person_id = e.person_id AND s.version = e.version
     GROUP BY e.site_id`,
    new Map(),
  );
  return new Map(rows.map((row) => [Number(row.site_id), Number(row.pending) > 0 ? "pending" : Number(row.excluded) === 0 ? "" : row.digest]));
}
