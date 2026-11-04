import { createClickHouseHttp } from "../clickhouse/index.js";
import { moveHistory } from "../workers/pipeline/backfill.js";

/**
 * `pnpm ch:move-history`: moves the old events table's history into events_v2 (AT11), oldest month
 * first. Run it after the pipeline writes events_v2 (EVENTS_TABLE) and the old table has drained; it
 * refuses otherwise. Safe to stop and rerun. Reports and collection keep running throughout.
 *
 *   CLICKHOUSE_URL, CLICKHOUSE_OWNER_USER (default tallyo_owner), CLICKHOUSE_OWNER_PASSWORD,
 *   CLICKHOUSE_DATABASE (default tallyo), MONTHS (how many months this run moves, default all),
 *   QUIET_MINUTES (how long the old table must have taken no row, default 30)
 */
const env = (name: string, fallback?: string): string => {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Set ${name}`);
  return value;
};

const database = env("CLICKHOUSE_DATABASE", "tallyo");
const owner = createClickHouseHttp({ url: env("CLICKHOUSE_URL"), user: env("CLICKHOUSE_OWNER_USER", "tallyo_owner"), password: env("CLICKHOUSE_OWNER_PASSWORD", "") });
const settings = (extra?: Record<string, unknown>) => ({ ...extra, database, max_execution_time: 0 });
const ch = {
  select: <Row>(text: string, params: ReadonlyMap<string, string>, options?: { settings?: Record<string, unknown> }) => owner.select<Row>(text, params, { settings: settings(options?.settings) }),
  insert: <Row>(table: string, rows: readonly Row[], options?: { settings?: Record<string, unknown> }) => owner.insert(table, rows, { settings: settings(options?.settings) }),
  command: (text: string, options?: { settings?: Record<string, unknown> }) => owner.command(text, { settings: settings(options?.settings) }),
};
const months = process.env.MONTHS === undefined ? undefined : Number(process.env.MONTHS);
const quietFor = Number(process.env.QUIET_MINUTES ?? 30) * 60_000;
const result = await moveHistory(ch as never, new Date(), { ...(months === undefined ? {} : { months }), quietFor, log: (line) => console.log(line) });
console.log(result.left === 0 ? `history moved (${result.moved.length} months this run)` : `${result.moved.length} months moved, ${result.left} left: rerun to continue`);
