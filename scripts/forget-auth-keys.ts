/**
 * Deletes Better Auth's signing keys from DATABASE_URL, so a copy of production made by
 * scripts/dev.sh mints fresh ones under the local BETTER_AUTH_SECRET instead of failing to
 * decrypt production's. Refuses unless DATABASE_URL names a Neon branch other than production's.
 */
import { createDatabase } from "@parlor/data";
import { sql } from "drizzle-orm";

const branch = process.env.NEON_BRANCH;
if (!branch || branch === "main") throw new Error("Set NEON_BRANCH to the non-production branch DATABASE_URL points at");

const database = await createDatabase();
try {
  await database.db.execute(sql`DELETE FROM jwks`);
  console.log(`== cleared production's auth signing keys on ${branch}`);
} finally {
  await database.close();
}
