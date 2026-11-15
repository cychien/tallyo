import { ActionError, type ActionContext } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import {
  type Category,
  type DetectDeps,
  isOn,
  KIND_IDS,
  kindCopy,
  type KindId,
  kindOf,
  linkOf,
  markAllRead,
  namesOf,
  pushWelcome,
  type Signal,
  vapidFromEnv,
  webPushChannel,
  publish,
} from "../notifications/index.js";
import { callerLocale } from "../i18n/preferences.js";
import { platform, rootDatabase } from "../platform/index.js";
import { memberships, notifications, notificationSettings, pushSubscriptions } from "../schema/index.js";
import { callerOf, type OrgId } from "../tenancy/index.js";
import { userAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

/**
 * A person's notifications and their choices (docs/notifications.md). Both are the person's own,
 * the same in every org they are in: the bell lists news from all of them.
 */
export interface NotificationItem {
  readonly id: string;
  readonly kind: KindId;
  readonly category: Category;
  readonly title: string;
  readonly body: string;
  /** The site's name, or the org's for a notification about the org. */
  readonly about: string;
  readonly orgId: string;
  readonly siteId: string | null;
  readonly at: string;
  readonly unread: boolean;
  /** Where it opens, carrying `?org=` so the app switches to that org first. */
  readonly url: string;
}

export interface NotificationSettings {
  readonly kinds: readonly { readonly id: KindId; readonly label: string; readonly example: string; readonly on: boolean }[];
  readonly devices: readonly { readonly id: string; readonly device: string; readonly createdAt: string }[];
  /** The device `endpoint` names, if it is one of `devices`. */
  readonly thisDevice: string | null;
  /** For `PushManager.subscribe`; null while the server has no VAPID keys. */
  readonly pushKey: string | null;
}

const LIST_LIMIT = 50;

export const notificationActions = {
  listNotifications: userAction({
    description: "Your latest notifications (good news about your sites, and a few messages about your orgs), newest first, from every org you are in.",
    input: z.object({}),
    reads: [notifications],
    run: async (_input, ctx): Promise<{ readonly items: readonly NotificationItem[] }> => {
      const userId = personOf(ctx);
      const rows = await ctx.db
        .select({ notification: notifications })
        .from(notifications)
        .innerJoin(memberships, and(eq(memberships.scope, notifications.scope), eq(memberships.userId, notifications.userId)))
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.lastAt))
        .limit(LIST_LIMIT);
      const names = await namesOf(ctx.db, rows.map((row) => row.notification));
      const locale = await callerLocale(ctx.db, ctx.request, userId);
      return {
        items: rows.flatMap(({ notification: row }) => {
          const kind = kindOf(row.kind);
          if (!kind) return [];
          const orgId = row.scope.slice(4) as OrgId;
          const rendered = kind.render(row.facts as never, row.count, locale);
          return [
            {
              id: row.id,
              kind: kind.id,
              category: kind.category,
              title: rendered.title,
              body: rendered.body,
              about: (row.siteId ? names.sites.get(row.siteId) : undefined) ?? names.orgs.get(row.scope) ?? "",
              orgId,
              siteId: row.siteId,
              at: row.lastAt.toISOString(),
              unread: row.readAt === null,
              url: linkOf(kind.id, orgId, row.siteId),
            },
          ];
        }),
      };
    },
  }),

  hasUnreadNotifications: userAction({
    description: "Whether you have notifications you have not seen yet (the bell's dot).",
    input: z.object({}),
    reads: [notifications],
    run: async (_input, ctx): Promise<{ readonly unread: boolean }> => {
      const userId = personOf(ctx);
      const [row] = await ctx.db
        .select({ id: notifications.id })
        .from(notifications)
        .innerJoin(memberships, and(eq(memberships.scope, notifications.scope), eq(memberships.userId, notifications.userId)))
        .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)))
        .limit(1);
      return { unread: row !== undefined };
    },
  }),

  markNotificationsRead: userAction({
    description: "Mark all your notifications as seen.",
    input: z.object({}),
    writes: [notifications],
    run: async (_input, ctx): Promise<{ readonly ok: true }> => {
      await markAllRead(ctx.db, personOf(ctx), platform().now());
      return { ok: true };
    },
  }),

  getNotificationSettings: userAction({
    description: "Which kinds of notifications you get, and the phones they are pushed to. Pass a push endpoint to learn whether it is one of them.",
    input: z.object({ endpoint: z.string().url().max(2000).optional() }),
    reads: [notificationSettings, pushSubscriptions, memberships],
    run: async ({ endpoint }, ctx): Promise<NotificationSettings> => {
      const userId = personOf(ctx);
      const [settings, devices, owner] = await Promise.all([
        ctx.db.select({ kinds: notificationSettings.kinds }).from(notificationSettings).where(eq(notificationSettings.userId, userId)),
        ctx.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId)).orderBy(pushSubscriptions.createdAt),
        ctx.db.select({ scope: memberships.scope }).from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.role, "owner"))).limit(1),
      ]);
      const choices = settings[0]?.kinds ?? {};
      const locale = await callerLocale(ctx.db, ctx.request, userId);
      return {
        kinds: KIND_IDS.map((id) => kindOf(id)!)
          .filter((kind) => kind.audience === "members" || owner.length > 0)
          .map((kind) => ({ id: kind.id, ...kindCopy(kind.id, locale), on: isOn(kind, choices) })),
        devices: devices.map((device) => ({ id: device.id, device: device.device, createdAt: device.createdAt.toISOString() })),
        thisDevice: devices.find((device) => device.endpoint === endpoint)?.id ?? null,
        pushKey: process.env.VAPID_PUBLIC_KEY ?? null,
      };
    },
  }),

  setNotificationKind: userAction({
    description: "Turn one kind of notification on or off, for every org and site you are in.",
    input: z.object({ kind: z.enum(KIND_IDS), on: z.boolean() }),
    writes: [notificationSettings],
    run: async ({ kind, on }, ctx): Promise<{ readonly kind: KindId; readonly on: boolean }> => {
      const userId = personOf(ctx);
      const [current] = await ctx.db.select({ kinds: notificationSettings.kinds }).from(notificationSettings).where(eq(notificationSettings.userId, userId));
      const kinds = { ...(current?.kinds ?? {}), [kind]: on };
      await ctx.db
        .insert(notificationSettings)
        .values({ userId, scope: `user:${userId}`, kinds })
        .onConflictDoUpdate({ target: notificationSettings.userId, set: { kinds } });
      return { kind, on };
    },
  }),

  addPushSubscription: userAction({
    description: "Push notifications to this phone: the subscription its browser made with the app's push key. The phone gets a confirmation right away.",
    input: z.object({
      endpoint: z.string().url().startsWith("https://").max(2000),
      p256dh: z.string().regex(/^[\w-]{80,100}$/),
      auth: z.string().regex(/^[\w-]{16,32}$/),
      device: z.string().trim().min(1).max(40).describe("What the person calls the phone, such as iPhone"),
    }),
    writes: [pushSubscriptions],
    run: async ({ endpoint, p256dh, auth, device }, ctx): Promise<{ readonly id: string }> => {
      const userId = personOf(ctx);
      const [row] = await ctx.db
        .insert(pushSubscriptions)
        .values({ id: crypto.randomUUID(), userId, scope: `user:${userId}`, endpoint, p256dh, auth, device })
        .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, scope: `user:${userId}`, p256dh, auth, device } })
        .returning();
      const outside = platform();
      const locale = await callerLocale(ctx.db, ctx.request, userId);
      outside.background(
        pushWelcome({ db: rootDatabase(), vapid: vapidFromEnv(outside.origin), now: outside.now }, row!, locale).catch((error: unknown) =>
          console.error(JSON.stringify({ event: "push_welcome_failed", error: String(error) })),
        ),
      );
      return { id: row!.id };
    },
  }),

  removePushSubscription: userAction({
    description: "Stop pushing notifications to one of your phones.",
    input: z.object({ id: z.string() }),
    writes: [pushSubscriptions],
    run: async ({ id }, ctx): Promise<{ readonly ok: true }> => {
      await ctx.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, personOf(ctx))));
      return { ok: true };
    },
  }),
};

function personOf(ctx: ActionContext): string {
  const caller = callerOf(ctx.principal);
  if (caller.kind === "member") return caller.userId;
  if (caller.kind === "key") throw new ActionError("forbidden", "An API key has no notifications; they belong to people.");
  throw new ActionError("unauthenticated", "Sign in first.");
}

/** What the engine and the detectors need, wired to the app's outside world. */
export function notificationDeps(db: Database): DetectDeps {
  const outside = platform();
  return {
    db,
    now: outside.now,
    announce: outside.announce,
    analytics: analyticsDeps(db),
    channels: [webPushChannel({ db, vapid: vapidFromEnv(outside.origin), now: outside.now })],
  };
}

/** Publishes a system message after the action's own write commits, without holding up its answer. */
export function publishInBackground(signals: readonly Signal[]): void {
  platform().background(
    publish(notificationDeps(rootDatabase()), signals).catch((error: unknown) =>
      console.error(JSON.stringify({ event: "notification_publish_failed", error: String(error), cause: String((error as { cause?: unknown }).cause) })),
    ),
  );
}
