import { fileURLToPath } from "node:url";

import { createDatabase, type DatabaseHandle } from "@parlor/data";
import { afterAll, beforeAll, expect, test } from "vitest";

import { authSecret, createAuth } from "./auth.js";

const SECRET = "a-test-secret-that-is-long-enough-for-better-auth";
let database: DatabaseHandle;

beforeAll(async () => {
  process.env.PARLOR_ORIGIN = "http://localhost:5199";
  process.env.BETTER_AUTH_SECRET = SECRET;
  database = await createDatabase({ dataDir: "memory://" });
  createAuth(database);
}, 60_000);

afterAll(() => database?.close());

test("a start that failed is tried again, and requests that arrive together share one start", async () => {
  await expect(authSecret()).rejects.toThrow();
  await database.migrate(fileURLToPath(new URL("./migrations", import.meta.url)));
  await expect(Promise.all([authSecret(), authSecret(), authSecret()])).resolves.toEqual([SECRET, SECRET, SECRET]);
});
