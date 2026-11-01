import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { addUsers, startApp, type TestApp } from "../test/app.js";

/**
 * A12 and the roles of D20, through the real Parlor server: the scope resolver, `orgAction` and
 * `siteAction`, the key bridge, and Postgres' composite keys.
 */
let app: TestApp;
let orgA: string;
let orgB: string;
let siteA: string;
let goalA: string;
let keyB: string;

beforeAll(async () => {
  app = await startApp();
  await addUsers(app.db, { id: "alice", email: "alice@a.test" }, { id: "bob", email: "bob@b.test" }, { id: "vera", email: "vera@a.test" });
  orgA = (await app.as("alice").call("createOrg", { name: "A Corp" })).id;
  orgB = (await app.as("bob").call("createOrg", { name: "B Corp" })).id;
  const a = app.as("alice", orgA);
  siteA = (await a.call("createSite", { name: "A shop", domain: "a.example.com" })).id;
  goalA = (await a.call("createGoal", { siteId: siteA, name: "Signup", match: { kind: "event", event: "signup" } })).id;
  await a.call("inviteMember", { email: "vera@a.test", role: "viewer" });
  const token = /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
  await app.as("vera").call("acceptInvitation", { token });
  keyB = (await app.as("bob", orgB).call("createApiKey", { name: "B agent", role: "admin" })).secret;
}, 60_000);

afterAll(() => app.close());

describe("A12 one org can read nothing of another", () => {
  const siteCalls = (siteId: string, goalId: string) =>
    [
      ["getSite", { siteId }],
      ["listGoals", { siteId }],
      ["deleteGoal", { siteId, goalId }],
      ["updateSite", { siteId, name: "pwned" }],
      ["listReports", { siteId }],
      ["listDashboards", { siteId }],
      ["query", { siteId, range: { last: "7d" }, report: { kind: "trend", metrics: ["visitors"] } }],
      ["listEventNames", { siteId }],
      ["rotateIngestKey", { siteId }],
      ["deleteSite", { siteId }],
    ] as const;

  test("a member of org B naming org A's site answers not_found, never its data", async () => {
    const b = app.as("bob", orgB);
    for (const [name, input] of siteCalls(siteA, goalA)) {
      await expect(b.call(name as never, input as never), name).rejects.toMatchObject({ code: "not_found" });
    }
  });

  test("a member of org B cannot pick org A with the header", async () => {
    await expect(app.as("bob", orgA).call("listSites", {})).rejects.toMatchObject({ code: "forbidden" });
  });

  test("an API key of org B cannot act in org A, whatever x-tallyo-org it sends", async () => {
    const key = app.withKey(keyB, orgA);
    expect(await key.call("listSites", {})).toEqual([]);
    for (const [name, input] of siteCalls(siteA, goalA).filter(([name]) => name !== "deleteGoal" && name !== "rotateIngestKey" && name !== "deleteSite")) {
      await expect(key.call(name as never, input as never), name).rejects.toMatchObject({ code: "not_found" });
    }
    expect(await key.call("listMyOrgs", {})).toEqual([{ id: orgB, name: "B Corp", role: "admin" }]);
  });

  test("org A's site is untouched", async () => {
    expect(await app.as("alice", orgA).call("getSite", { siteId: siteA })).toMatchObject({ name: "A shop" });
  });
});

describe("roles (D20) and keys (D21)", () => {
  test("a viewer reads but cannot run admin actions", async () => {
    const vera = app.as("vera", orgA);
    expect(await vera.call("listSites", {})).toHaveLength(1);
    await expect(vera.call("createSite", { name: "x", domain: "x.example.com" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(vera.call("createGoal", { siteId: siteA, name: "g", match: { kind: "event", event: "x" } })).rejects.toMatchObject({ code: "forbidden" });
    await expect(vera.call("listApiKeys", {})).rejects.toMatchObject({ code: "forbidden" });
  });

  test("an admin key works with admin rights, cannot mint keys, and confirm-gated actions wait for a person", async () => {
    const key = app.withKey(keyB);
    const site = await key.call("createSite", { name: "B shop", domain: "b.example.com" });
    expect(site).toMatchObject({ name: "B shop", timezone: "Asia/Taipei", currency: "TWD" });
    await expect(key.call("createApiKey", { name: "child", role: "viewer" })).rejects.toMatchObject({ code: "confirmation_unavailable" });
    await expect(key.call("deleteSite", { siteId: site.id })).rejects.toMatchObject({ code: "confirmation_unavailable" });
  });

  test("an admin cannot create an unattended key or invite an owner; the last owner cannot leave", async () => {
    await app.as("alice", orgA).call("changeMemberRole", { userId: "vera", role: "admin" });
    const vera = app.as("vera", orgA);
    await expect(vera.call("createApiKey", { name: "k", role: "admin", unattended: true })).rejects.toMatchObject({ code: "forbidden" });
    await expect(vera.call("inviteMember", { email: "x@a.test", role: "owner" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(vera.call("changeMemberRole", { userId: "alice", role: "viewer" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(app.as("alice", orgA).call("leaveOrg", {})).rejects.toMatchObject({ code: "invalid_input" });
    await app.as("alice", orgA).call("changeMemberRole", { userId: "vera", role: "viewer" });
  });

  test("a revoked key is refused from the next request", async () => {
    const issued = await app.as("bob", orgB).call("createApiKey", { name: "temp", role: "viewer" });
    expect(await app.withKey(issued.secret).call("listSites", {})).toHaveLength(1);
    await app.as("bob", orgB).call("revokeApiKey", { keyId: issued.id });
    await expect(app.withKey(issued.secret).call("listSites", {})).rejects.toMatchObject({ code: "unauthenticated" });
  });

  test("a user in no org gets a user scope where only user actions work", async () => {
    await addUsers(app.db, { id: "nobody", email: "nobody@x.test" });
    expect(await app.as("nobody").call("listMyOrgs", {})).toEqual([]);
    await expect(app.as("nobody").call("listSites", {})).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("the edge projection follows site and org changes", () => {
  test("a new site is published to KV collecting, a deleted one stops, a deleted org's sites vanish", async () => {
    const alice = app.as("alice", orgA);
    const detail = await alice.call("getSite", { siteId: siteA });
    const config = JSON.parse(app.kv.get(`site:${detail.publicKey}`)!);
    expect(config).toMatchObject({ v: 1, currency: "TWD", collecting: true, excludedIps: [], ingestSecretHashes: [] });

    await alice.call("updateSite", { siteId: siteA, excludedIps: ["203.0.113.0/24"], unwantedReferrers: ["sso.a.test"] });
    expect(JSON.parse(app.kv.get(`site:${detail.publicKey}`)!)).toMatchObject({ excludedIps: ["203.0.113.0/24"], unwantedReferrers: ["sso.a.test"] });

    const { key } = await alice.call("rotateIngestKey", { siteId: siteA });
    expect(key).toMatch(new RegExp(`^sk_${detail.publicKey}_[A-Za-z0-9]{40}$`));
    expect(JSON.parse(app.kv.get(`site:${detail.publicKey}`)!).ingestSecretHashes).toHaveLength(1);

    const other = await alice.call("createSite", { name: "A blog", domain: "blog.a.example.com", currency: "USD", timezone: "Asia/Tokyo" });
    await alice.call("deleteSite", { siteId: other.id });
    expect(JSON.parse(app.kv.get(`site:${other.publicKey}`)!)).toMatchObject({ collecting: false, currency: "USD" });
    expect(app.policies.filter((row) => row.site_id === JSON.parse(app.kv.get(`site:${other.publicKey}`)!).chId).at(-1)).toMatchObject({ retention_days: 0 });

    const doomed = await app.as("bob").call("createOrg", { name: "Doomed" });
    const site = await app.as("bob", doomed.id).call("createSite", { name: "D", domain: "d.example.com" });
    await app.as("bob", doomed.id).call("deleteOrg", { confirmName: "Doomed" });
    expect(app.kv.has(`site:${site.publicKey}`)).toBe(false);
  });
});
