import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { createDatabase } from "@parlor/data";
import { createServer, type FrameworkServer, type ServerPlugin } from "@parlor/server";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

import { registry } from "../actions/index.js";
import type { Preview } from "../platform/environment.js";
import { tallyoRoutes } from "../platform/routes.js";
import { writeJobsMarker, writeSeedMarker } from "./marker.js";
import { REVIEWER } from "./reviewer.js";
import { HEALTH_PATH, type PreviewDeps, previewRoutes, SIGN_IN_PATH } from "./routes.js";

const ORIGIN = "http://preview.test";
const REVISION = "3f2c9e1/41-1";
const HTML = { accept: "text/html,application/xhtml+xml" };

let dir: string;

beforeAll(() => void (dir = mkdtempSync(join(tmpdir(), "tallyo-preview-"))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The app's server with these plugins on a database of its own, which closing the server closes. */
async function serve(plugins: readonly ServerPlugin[]): Promise<FrameworkServer> {
  const database = await createDatabase({ dataDir: "memory://", migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)) });
  return createServer({ actions: registry, database, plugins: [tallyoRoutes(), ...plugins] });
}

let markers = 0;
function preview(): Preview {
  markers++;
  return { revision: REVISION, pipelinePassword: "p", seedMarker: join(dir, `seed-${markers}.json`), jobsSecret: "j", jobsMarker: join(dir, `jobs-${markers}.json`) };
}

const signedIn: PreviewDeps["signIn"] = async ({ email }) => [`better-auth.session_token=token-of-${email}; Path=/; HttpOnly; SameSite=Lax`];
const clickhouseUp: PreviewDeps["platform"] = () => ({ control: { select: async () => [], insert: async () => undefined, command: async () => undefined } });

const get = (server: FrameworkServer, path: string, headers: Record<string, string> = {}) => server.fetch(new Request(`${ORIGIN}${path}`, { headers }));

describe("without PREVIEW=1 the server has no preview routes", () => {
  test.each([SIGN_IN_PATH, `${SIGN_IN_PATH}?next=/`, HEALTH_PATH])("%s answers 404", async (path) => {
    const server = await serve([]);
    expect((await get(server, path)).status).toBe(404);
    expect((await get(server, path, HTML)).status).toBe(404);
    await server.close();
  });
});

describe("the health route", () => {
  test("answers 503 with the revision until this revision's seed finished", async () => {
    const settings = preview();
    const server = await serve([previewRoutes(settings, { platform: clickhouseUp, signIn: signedIn })]);
    const before = await get(server, HEALTH_PATH, HTML);
    expect([before.status, before.headers.get("x-preview-revision"), await before.text()]).toEqual([503, REVISION, "starting: seed\n"]);

    await writeSeedMarker(settings.seedMarker, { revision: "0ld0ld0/40-1", scenarios: [], seededAt: "2026-12-08T00:00:00.000Z" });
    expect((await get(server, HEALTH_PATH, HTML)).status).toBe(503);

    await writeSeedMarker(settings.seedMarker, { revision: REVISION, scenarios: ["archived-site"], seededAt: "2026-12-08T00:00:00.000Z" });
    expect(await (await get(server, HEALTH_PATH)).text()).toBe("starting: jobs\n");

    await writeJobsMarker(settings.jobsMarker, { revision: REVISION, ranAt: "2026-12-08T00:01:00.000Z", failed: [] });
    const ready = await get(server, HEALTH_PATH, HTML);
    expect([ready.status, ready.headers.get("x-preview-revision"), ready.headers.get("cache-control"), await ready.text()]).toEqual([200, REVISION, "no-store", "ready\n"]);
    expect((await get(server, HEALTH_PATH)).status).toBe(200);
    await server.close();
  });

  test("answers 503 naming the cron's failed jobs", async () => {
    const settings = preview();
    await writeSeedMarker(settings.seedMarker, { revision: REVISION, scenarios: [], seededAt: "2026-12-08T00:00:00.000Z" });
    await writeJobsMarker(settings.jobsMarker, { revision: REVISION, ranAt: "2026-12-08T00:01:00.000Z", failed: [{ job: "appMinute", error: "Error: App job minute answered 500" }] });
    const server = await serve([previewRoutes(settings, { platform: clickhouseUp, signIn: signedIn })]);
    const response = await get(server, HEALTH_PATH);
    expect([response.status, await response.text()]).toEqual([503, "starting: jobs failed: appMinute: Error: App job minute answered 500\n"]);
    await server.close();
  });

  test("answers 503 while ClickHouse does not", async () => {
    const settings = preview();
    await writeSeedMarker(settings.seedMarker, { revision: REVISION, scenarios: [], seededAt: "2026-12-08T00:00:00.000Z" });
    const clickhouseDown: PreviewDeps["platform"] = () => ({
      control: { select: () => Promise.reject(new Error("connection refused")), insert: async () => undefined, command: async () => undefined },
    });
    const server = await serve([previewRoutes(settings, { platform: clickhouseDown, signIn: signedIn })]);
    const response = await get(server, HEALTH_PATH, HTML);
    expect([response.status, response.headers.get("x-preview-revision"), await response.text()]).toEqual([503, REVISION, "starting: clickhouse\n"]);
    await server.close();
  });
});

describe("the sign-in route", () => {
  test("signs in as the review account and redirects to next", async () => {
    const asked: string[] = [];
    const server = await serve([previewRoutes(preview(), { platform: clickhouseUp, signIn: async (account) => (asked.push(account.email), signedIn(account)) })]);
    const response = await get(server, `${SIGN_IN_PATH}?next=${encodeURIComponent("/sites/site_preview?range=30d")}`, HTML);
    expect([response.status, response.headers.get("location"), response.headers.getSetCookie()]).toEqual([
      303,
      "/sites/site_preview?range=30d",
      ["better-auth.session_token=token-of-reviewer@example.com; Path=/; HttpOnly; SameSite=Lax"],
    ]);
    expect(asked).toEqual([REVIEWER.email]);
    await server.close();
  });

  test("goes to / without next", async () => {
    const server = await serve([previewRoutes(preview(), { platform: clickhouseUp, signIn: signedIn })]);
    expect((await get(server, SIGN_IN_PATH)).headers.get("location")).toBe("/");
    await server.close();
  });

  test.each(["https://evil.example/", "//evil.example", "/\\evil.example", "/%2F%2Fevil.example", "/sites/../x"])("refuses next=%s and signs nobody in", async (next) => {
    let signIns = 0;
    const server = await serve([previewRoutes(preview(), { platform: clickhouseUp, signIn: async (account) => (signIns++, signedIn(account)) })]);
    const response = await get(server, `${SIGN_IN_PATH}?next=${encodeURIComponent(next)}`);
    expect([response.status, response.headers.get("location"), response.headers.getSetCookie(), await response.text()]).toEqual([
      400,
      null,
      [],
      "next must be a path on this origin, such as /sites\n",
    ]);
    expect(signIns).toBe(0);
    await server.close();
  });

  test("answers 503 while the review account is not seeded", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const server = await serve([previewRoutes(preview(), { platform: clickhouseUp, signIn: () => Promise.reject(new Error("Invalid email or password")) })]);
    const response = await get(server, SIGN_IN_PATH);
    expect([response.status, await response.text()]).toEqual([503, "The review account is not seeded yet\n"]);
    expect(logged).toHaveBeenCalledWith('{"event":"preview_sign_in_failed","error":"Error: Invalid email or password"}');
    logged.mockRestore();
    await server.close();
  });
});
