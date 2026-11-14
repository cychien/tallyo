import { createClickHouseHttp } from "../clickhouse/index.js";
import { runDemoTraffic } from "../workers/pipeline/demo.js";

/**
 *   CLICKHOUSE_URL=... CLICKHOUSE_PIPELINE_PASSWORD=... pnpm demo:traffic
 *
 * Fills a local ClickHouse with the public demo's traffic at once, as the pipeline's hourly job
 * does over a couple of days in production. Needs the app to have created the demo (its minute job,
 * with DEMO_TOKEN set). Safe to run again: it writes only what is missing.
 */
const ch = createClickHouseHttp({
  url: process.env.CLICKHOUSE_URL ?? "http://127.0.0.1:18123",
  user: "tallyo_pipeline",
  password: process.env.CLICKHOUSE_PIPELINE_PASSWORD ?? "dev-pipeline",
});

let total = 0;
for (let run = 1; ; run++) {
  const { written } = await runDemoTraffic(ch, new Date());
  total += written;
  console.log(`run ${run}: ${written} events`);
  if (written === 0) break;
}
console.log(`${total} demo events written`);
