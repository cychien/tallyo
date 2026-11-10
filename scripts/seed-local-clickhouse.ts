/**
 * `pnpm dev`: writes the ClickHouse site policies and calendars of the Neon branch's sites into the
 * local ClickHouse (scripts/dev.sh). Refuses any ClickHouse but a loopback one.
 */
import { createDatabase } from "@parlor/data";

import { createClickHouseHttp } from "../clickhouse/http.js";
import { seedControlPlane } from "../edge/index.js";

const url = process.env.CLICKHOUSE_URL ?? "";
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) throw new Error(`CLICKHOUSE_URL must be a local ClickHouse, not ${url}`);

const control = createClickHouseHttp({ url, user: "tallyo_control", password: process.env.CLICKHOUSE_CONTROL_PASSWORD ?? "" });
const database = await createDatabase();
try {
  const { seeded } = await seedControlPlane(database.db, control, new Date());
  console.log(seeded > 0 ? `== seeded ${seeded} sites into the local ClickHouse` : "== local ClickHouse knows every site");
} finally {
  await database.close();
}
