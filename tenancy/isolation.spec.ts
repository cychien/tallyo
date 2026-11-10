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
    expect(await key.call("listMyOrgs", {})).toEqual([{ id: orgB, name: "B Corp", avatar: null, role: "admin" }]);
  });

  test("org A's site is untouched", async () => {
    expect(await app.as("alice", orgA).call("getSite", { siteId: siteA })).toMatchObject({ name: "A shop" });
  });
});

describe("roles (D20) and keys (D21)", () => {
  test("a viewer reads, and admin actions are hidden from it (D38 visibility answers not_found)", async () => {
    const vera = app.as("vera", orgA);
    expect(await vera.call("listSites", {})).toHaveLength(1);
    await expect(vera.call("createSite", { name: "x", domain: "x.example.com" })).rejects.toMatchObject({ code: "not_found" });
    await expect(vera.call("createGoal", { siteId: siteA, name: "g", match: { kind: "event", event: "x" } })).rejects.toMatchObject({ code: "not_found" });
    await expect(vera.call("listApiKeys", {})).rejects.toMatchObject({ code: "not_found" });
  });

  test("an admin key works with admin rights, cannot mint keys, and confirm-gated actions wait for a person", async () => {
    const key = app.withKey(keyB);
    const site = await key.call("createSite", { name: "B shop", domain: "b.example.com" });
    expect(site).toMatchObject({ name: "B shop", timezone: "Asia/Taipei", currency: "TWD" });
    await expect(key.call("createApiKey", { name: "child", role: "viewer" })).rejects.toMatchObject({ code: "confirmation_unavailable" });
    await expect(key.call("deleteSite", { siteId: site.id })).rejects.toMatchObject({ code: "not_found" });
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

    const chId = config.chId as number;
    const latestCalendar = () => app.calendars.filter((row) => row.site_id === chId).at(-1);
    expect(app.policies.filter((row) => row.site_id === chId).at(-1)).toMatchObject({ timezone: "Asia/Taipei" });
    expect(latestCalendar()).toMatchObject({ gen: 1, timezone: "Asia/Taipei", offset_s: 28800, valid_to: "2099-12-31 23:59:59" });
    await alice.call("updateSite", { siteId: siteA, name: "Renamed" });
    expect(latestCalendar()).toMatchObject({ gen: 1 });
    await alice.call("updateSite", { siteId: siteA, timezone: "America/New_York" });
    expect(app.policies.filter((row) => row.site_id === chId).at(-1)).toMatchObject({ timezone: "America/New_York" });
    const published = app.calendars.filter((row) => row.site_id === chId && row.gen === 2);
    expect(published.find((row) => row.valid_from === "2026-03-08 07:00:00")).toMatchObject({ offset_s: -14400, valid_to: "2026-11-01 05:59:59" });
    await alice.call("updateSite", { siteId: siteA, timezone: "America/New_York" });
    expect(latestCalendar()).toMatchObject({ gen: 2 });

    const doomed = await app.as("bob").call("createOrg", { name: "Doomed" });
    const site = await app.as("bob", doomed.id).call("createSite", { name: "D", domain: "d.example.com" });
    await app.as("bob", doomed.id).call("deleteOrg", { confirmName: "Doomed" });
    expect(app.kv.has(`site:${site.publicKey}`)).toBe(false);
  });
});

describe("D38: keys are first-class principals with visibility and a confirmation policy", () => {
  async function mcpTools(secret: string): Promise<string[]> {
    const headers = { authorization: `Bearer ${secret}`, "content-type": "application/json", accept: "application/json, text/event-stream" };
    const call = (body: unknown) => app.fetch(new Request("http://app.test/_parlor/mcp", { method: "POST", headers, body: JSON.stringify(body) }));
    await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "spec", version: "1" } } });
    const text = await (await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })).text();
    const json = JSON.parse(text.split("\n").find((line) => line.startsWith("data: "))?.slice(6) ?? text) as { result: { tools: { name: string }[] } };
    return json.result.tools.map((tool) => tool.name).sort();
  }

  test("a viewer key lists only what a viewer can run, and no screen tools", async () => {
    const viewer = (await app.as("bob", orgB).call("createApiKey", { name: "reader", role: "viewer" })).secret;
    const tools = await mcpTools(viewer);
    expect(tools).toContain("query");
    expect(tools).toContain("listSites");
    expect(tools).not.toContain("createSite");
    expect(tools).not.toContain("createApiKey");
    expect(tools.filter((name) => name.startsWith("ui_"))).toEqual([]);
    await expect(app.withKey(viewer).call("createSite", { name: "x", domain: "x.example.com" })).rejects.toMatchObject({ code: "not_found" });
  });

  test("a person in two orgs who has not picked one is told how to pick, not that the action is unknown", async () => {
    await app.as("bob", orgB).call("inviteMember", { email: "vera@a.test", role: "viewer" });
    const token = /\/invite\/(\w+)/.exec(app.mail.at(-1)!.text)![1]!;
    await app.as("vera").call("acceptInvitation", { token });
    await expect(app.as("vera").call("listSites", {})).rejects.toMatchObject({ code: "invalid_input", message: expect.stringContaining("Pick an organization") });
  });

  test("an unattended key runs confirm-gated actions; an attended one is refused at once", async () => {
    const unattended = (await app.as("bob", orgB).call("createApiKey", { name: "robot", role: "admin", unattended: true })).secret;
    const site = await app.withKey(unattended).call("createSite", { name: "Temp", domain: "temp.example.com" });
    const goal = await app.withKey(unattended).call("createGoal", { siteId: site.id, name: "g", match: { kind: "event", event: "x" } });
    expect(await app.withKey(unattended).call("deleteGoal", { siteId: site.id, goalId: goal.id })).toEqual({ deleted: goal.id });
    const attended = (await app.as("bob", orgB).call("createApiKey", { name: "careful", role: "admin" })).secret;
    const kept = await app.withKey(attended).call("createGoal", { siteId: site.id, name: "k", match: { kind: "event", event: "y" } });
    await expect(app.withKey(attended).call("deleteGoal", { siteId: site.id, goalId: kept.id })).rejects.toMatchObject({ code: "confirmation_unavailable" });
  });
});

describe("a member of several orgs and their sidebar agent", () => {
  test("a turn acts in its conversation's org, whatever org header its agent sends", async () => {
    const second = (await app.as("alice").call("createOrg", { name: "A Labs" })).id;
    await app.as("alice", second).call("createSite", { name: "Labs shop", domain: "labs.example.com" });
    for (const header of [undefined, second]) {
      const sites = await app.inTurn("alice", `org:${orgA}`, header).call("listSites", {});
      expect(sites.map((site) => site.id), header).toEqual([siteA]);
    }
  });

  test("a turn naming an org its user left, or never joined, is refused", async () => {
    await expect(app.inTurn("alice", `org:${orgB}`).call("listSites", {})).rejects.toMatchObject({ code: "forbidden" });
    await expect(app.inTurn("alice", "user:bob").call("listSites", {})).rejects.toMatchObject({ code: "forbidden" });
  });
});
