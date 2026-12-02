import { fileURLToPath } from "node:url";

import { type ActionClient, createActionClient } from "@parlor/client";
import { asId, type Principal } from "@parlor/core";
import type { ActionsOf } from "@parlor/core/registry";
import { createDatabase, type Database } from "@parlor/data";
import { AuthFailure, type AuthProvider, createServer } from "@parlor/server";

import { registry } from "../actions/index.js";
import { polarUnconfigured } from "../billing/index.js";
import { unconfiguredSafety } from "../links/index.js";
import { type EdgeStore, overridePlatform, type Platform } from "../platform/index.js";
import { tallyoRoutes } from "../platform/routes.js";
import * as schema from "../schema/index.js";
import { confirmationFor, visibleActions } from "../actions/policies.js";
import { apiKeyVerifier, createScopeResolver } from "../tenancy/index.js";

/**
 * The real Parlor server with Tallyo's registry, scope resolver and key bridge, on an in-memory
 * PGlite, behind a test identity provider: `x-test-user` names the signed-in user. Outside
 * adapters (KV, ClickHouse control writes, mail) are recorded in memory unless a spec passes its own.
 */
export type App = ActionClient<ActionsOf<typeof registry>>;

export interface TestApp {
  readonly db: Database;
  /** A signed-in user, optionally acting in an org (the x-tallyo-org header) and sending `headers`, such as Cloudflare's cf-ipcountry. */
  as(userId: string, orgId?: string, headers?: Readonly<Record<string, string>>): App;
  /** The user's inline agent inside a chat turn whose conversation is in `scope`. */
  inTurn(userId: string, scope: string, orgId?: string): App;
  /** A caller with an API key. */
  withKey(secret: string, orgId?: string): App;
  readonly kv: Map<string, string>;
  readonly policies: Record<string, unknown>[];
  readonly calendars: Record<string, unknown>[];
  readonly mail: { to: readonly string[]; subject: string; text: string; html: string }[];
  /** The server itself, for routes that are not actions (webhooks, jobs). */
  fetch(request: Request): Promise<Response>;
  /** Waits for the work actions handed to `platform().background`, including work it started. */
  settled(): Promise<void>;
  close(): Promise<void>;
}

function testAuth(db: () => Database): AuthProvider {
  const keys = apiKeyVerifier(db);
  return {
    name: "test-auth",
    enforcing: true,
    setup: () => ({}),
    authenticate: async (request) => {
      const bearer = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      if (bearer?.startsWith(keys.prefix)) {
        const key = await keys.verify(bearer, request);
        if (!key) throw new AuthFailure("invalid", "The API key is invalid or revoked.", { challenge: false });
        return key;
      }
      const user = request.headers.get("x-test-user");
      if (!user) return { kind: "anonymous" } satisfies Principal;
      const turnScope = request.headers.get("x-test-turn-scope");
      if (turnScope) {
        return {
          kind: "agent",
          userId: asId("user", user),
          grantId: asId("grant", `grant-${user}`),
          agent: { name: "Claude Code", verified: true },
          turn: { threadId: asId("thread", "thread-1"), turnId: asId("turn", "turn-1"), hostId: asId("host", `mac-${user}`), clientId: "tab", scope: turnScope },
        } satisfies Principal;
      }
      return { kind: "user", userId: asId("user", user), sessionId: `session-${user}` };
    },
    challenge: () => new Response(null, { status: 401 }),
    revoked: () => new AbortController().signal,
  };
}

export async function startApp(platform: Partial<Platform> = {}): Promise<TestApp> {
  const database = await createDatabase({
    dataDir: "memory://",
    migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)),
  });
  const kv = new Map<string, string>();
  const policies: Record<string, unknown>[] = [];
  const calendars: Record<string, unknown>[] = [];
  const mail: TestApp["mail"] = [];
  const background: Promise<unknown>[] = [];
  const edge: EdgeStore = {
    put: async (key, value) => void kv.set(key, value),
    delete: async (key) => void kv.delete(key),
  };
  const restore = overridePlatform({
    edge,
    control: {
      insert: async (table, rows) => void (table === "site_calendars" ? calendars : policies).push(...(rows as Record<string, unknown>[])),
      select: async () => [],
      command: async () => {},
    },
    mailer: { send: async (message) => void mail.push({ ...message }) },
    polar: polarUnconfigured(),
    linkSafety: unconfiguredSafety,
    now: () => new Date(),
    origin: "http://app.test",
    background: (work) => void background.push(work),
    ...platform,
  });
  const server = createServer({
    actions: registry,
    database,
    scope: createScopeResolver(() => database.db),
    auth: testAuth(() => database.db),
    plugins: [tallyoRoutes()],
    visible: (caller, request) => visibleActions(caller, request, () => database.db),
    confirmation: confirmationFor,
  });
  const client = (headers: Record<string, string>): App =>
    createActionClient<ActionsOf<typeof registry>>({
      baseUrl: "http://app.test",
      headers: () => headers,
      fetch: (input, init) => server.fetch(new Request(input, init)),
    });
  return {
    db: database.db,
    as: (userId, orgId, headers) => client({ ...headers, "x-test-user": userId, ...(orgId ? { "x-tallyo-org": orgId } : {}) }),
    inTurn: (userId, scope, orgId) =>
      client({ "x-test-user": userId, "x-test-turn-scope": scope, ...(orgId ? { "x-tallyo-org": orgId } : {}) }),
    withKey: (secret, orgId) => client({ authorization: `Bearer ${secret}`, ...(orgId ? { "x-tallyo-org": orgId } : {}) }),
    kv,
    policies,
    calendars,
    mail,
    fetch: (request) => Promise.resolve(server.fetch(request)),
    settled: async () => {
      while (background.length > 0) await Promise.all(background.splice(0));
    },
    close: async () => {
      restore();
      await server.close();
    },
  };
}

/** Better Auth's user rows, which memberships join for names and emails. */
export async function addUsers(db: Database, ...users: readonly { id: string; email: string; name?: string }[]): Promise<void> {
  await db.insert(schema.user).values(users.map((user) => ({ id: user.id, email: user.email, name: user.name ?? user.id, emailVerified: true })));
}
