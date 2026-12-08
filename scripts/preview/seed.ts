import { createDatabase } from "@parlor/data";

import { authApi, createAuth } from "../../auth.js";
import { createClickHouseHttp } from "../../clickhouse/index.js";
import { readEnvironment } from "../../platform/environment.js";
import { platform } from "../../platform/index.js";
import { writeSeedMarker } from "../../preview/marker.js";
import { seedPreview } from "../../preview/seed.js";

/**
 * The preview's seed stage (.preview/app.json): after scripts/preview/prepare.sh, before serve.
 * Migrates PGlite, seeds it and ClickHouse (preview/seed.ts), then writes the marker the health
 * route waits for. Exits non-zero on any failure, which fails the boot.
 */
const started = Date.now();
const environment = readEnvironment(process.env);
const preview = environment.preview;
if (!preview) throw new Error("The preview seed runs only with PREVIEW=1");

const database = await createDatabase({ migrationsFolder: "migrations" });
createAuth(database);
const result = await seedPreview(
  {
    db: database.db,
    platform: platform(),
    pipeline: createClickHouseHttp({ url: environment.clickhouse.url, user: "tallyo_pipeline", password: preview.pipelinePassword }),
    now: new Date(),
  },
  async ({ name, email, password }) => {
    const { user } = await authApi().signUpEmail({ body: { name, email, password } });
    return { userId: user.id };
  },
);
await database.close();
await writeSeedMarker(preview.seedMarker, { revision: preview.revision, scenarios: result.scenarios, seededAt: new Date().toISOString() });
console.log(JSON.stringify({ event: "preview_seeded", revision: preview.revision, events: result.events, scenarios: result.scenarios, ms: Date.now() - started }));
