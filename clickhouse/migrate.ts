import type { ClickHouseHttp } from "./http.js";

/**
 * Applies `clickhouse/migrations/*.sql` in name order, once each, recorded in `_tallyo_migrations`
 * (MergeTree of id + checksum). Run by CI before deploying either Worker or the app
 * (`pnpm ch:migrate`), as the `tallyo_owner` user the definer views name. A changed checksum of
 * an applied file fails the run: history is append-only, like the Drizzle migrations.
 *
 * ClickHouse DDL is not transactional; every statement is written idempotent (IF NOT EXISTS) so a
 * run that died halfway is finished by the next one.
 *
 * A dictionary's source query runs outside the session, in the server's default database, so the
 * files name tables there as `{{database}}.<table>`; the runner fills in the target database.
 */
export interface MigrationFile {
  readonly id: string;
  readonly sql: string;
}

export async function migrate(
  client: ClickHouseHttp,
  files: readonly MigrationFile[],
  database: string,
): Promise<{ readonly applied: readonly string[] }> {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(database)) throw new Error(`Invalid database name ${database}`);
  await client.command(
    "CREATE TABLE IF NOT EXISTS _tallyo_migrations (id String, checksum String, applied_at DateTime DEFAULT now()) ENGINE = ReplacingMergeTree ORDER BY id",
  );
  const done = new Map(
    (await client.select<{ id: string; checksum: string }>("SELECT id, checksum FROM _tallyo_migrations FINAL", new Map())).map(
      (row) => [row.id, row.checksum],
    ),
  );
  const applied: string[] = [];
  for (const file of [...files].sort((a, b) => a.id.localeCompare(b.id))) {
    const checksum = await sha256Hex(file.sql);
    const recorded = done.get(file.id);
    if (recorded !== undefined) {
      if (recorded !== checksum) throw new Error(`ClickHouse migration ${file.id} changed after it was applied`);
      continue;
    }
    for (const statement of splitStatements(file.sql.replaceAll("{{database}}", database))) await client.command(statement);
    await client.insert("_tallyo_migrations", [{ id: file.id, checksum }]);
    applied.push(file.id);
  }
  return { applied };
}

/** Top-level `;`-separated statements, ignoring `;` inside quotes and comments; comment-only chunks dropped. */
export function splitStatements(sql: string): readonly string[] {
  const statements: string[] = [];
  let current = "";
  let quote: string | undefined;
  for (let i = 0; i < sql.length; i++) {
    const char = sql[i]!;
    if (quote) {
      current += char;
      if (char === "\\") {
        current += sql[++i] ?? "";
      } else if (char === quote) {
        if (sql[i + 1] === quote) current += sql[++i];
        else quote = undefined;
      }
    } else if (char === "-" && sql[i + 1] === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end;
      current += "\n";
    } else if (char === "'" || char === '"' || char === "`") {
      quote = char;
      current += char;
    } else if (char === ";") {
      statements.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  statements.push(current);
  return statements.map((statement) => statement.trim()).filter((statement) => statement !== "");
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
