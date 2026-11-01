import type { ClickHouseHttp } from "./http.js";

/**
 * Applies `clickhouse/migrations/*.sql` in name order, once each, recorded in `_tallyo_migrations`
 * (MergeTree of id + checksum). Run by CI before deploying either Worker or the app
 * (`pnpm ch:migrate`), as the `tallyo_owner` user the definer views name. A changed checksum of
 * an applied file fails the run: history is append-only, like the Drizzle migrations.
 *
 * ClickHouse DDL is not transactional; every statement is written idempotent (IF NOT EXISTS) so a
 * run that died halfway is finished by the next one.
 */
export interface MigrationFile {
  readonly id: string;
  readonly sql: string;
}

export async function migrate(
  client: ClickHouseHttp,
  files: readonly MigrationFile[],
): Promise<{ readonly applied: readonly string[] }> {
  // TODO: ensure ledger; read applied ids+checksums; for each new file split on `;\n` at top level
  // and client.command each statement; insert ledger row.
  void client;
  void files;
  throw new Error("not implemented");
}
