import type { Database } from "@parlor/data";
import { eq, inArray } from "drizzle-orm";

import { DEFAULT_LOCALE, defineMessages, type Locale } from "../i18n/index.js";
import { pushSubscriptions } from "../schema/index.js";
import type { Channel, Delivery } from "./engine.js";
import { base64url, type PushOutcome, type PushTarget, sendPush, type VapidKeys } from "./web-push.js";

/**
 * Web Push to the phones a person turned notifications on for. A notification's pushes share a
 * tag (the service worker replaces the shown one) and a topic (the push service replaces one still
 * waiting), so a merged summary never stacks under its first push.
 */
export interface PushMessage {
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly tag: string;
  /** A replacement of a notification already shown: no sound or vibration again. */
  readonly quiet: boolean;
}

export type Sender = (target: PushTarget, payload: string, vapid: VapidKeys, options: { readonly ttl: number; readonly topic?: string; readonly urgency?: "normal" | "high" }) => Promise<PushOutcome>;

/** News loses its point within hours; a phone offline longer gets the bell instead. */
const TTL_SECONDS = 6 * 3600;

export function webPushChannel(deps: { readonly db: Database; readonly vapid: VapidKeys | null; readonly now: () => Date; readonly send?: Sender }): Channel {
  return {
    name: "web-push",
    deliver: async (deliveries) => {
      const { vapid } = deps;
      if (!vapid || deliveries.length === 0) return;
      const userIds = [...new Set(deliveries.map((delivery) => delivery.userId))];
      const subscriptions = await deps.db.select().from(pushSubscriptions).where(inArray(pushSubscriptions.userId, userIds));
      await Promise.all(
        deliveries.flatMap((delivery) =>
          subscriptions
            .filter((subscription) => subscription.userId === delivery.userId)
            .map(async (subscription) => sendTo(deps, vapid, subscription, await messageOf(delivery))),
        ),
      );
    },
  };
}

/** The confirmation a phone gets right after it turns notifications on. */
export async function pushWelcome(
  deps: { readonly db: Database; readonly vapid: VapidKeys | null; readonly now: () => Date; readonly send?: Sender },
  subscription: typeof pushSubscriptions.$inferSelect,
  locale: Locale = DEFAULT_LOCALE,
): Promise<void> {
  if (!deps.vapid) return;
  const t = welcome.in(locale);
  await sendTo(deps, deps.vapid, subscription, { title: t("title"), body: t("body"), url: "/", tag: "welcome", quiet: false });
}

const welcome = defineMessages({
  "zh-TW": { title: "通知已開啟", body: "有好消息時，Tallyo 會第一時間告訴你。" },
  "zh-CN": { title: "通知已开启", body: "有好消息时，Tallyo 会第一时间告诉你。" },
  en: { title: "Notifications are on", body: "Tallyo will tell you the moment there's good news." },
});

async function sendTo(
  deps: { readonly db: Database; readonly now: () => Date; readonly send?: Sender },
  vapid: VapidKeys,
  subscription: typeof pushSubscriptions.$inferSelect,
  message: PushMessage,
): Promise<void> {
  const send = deps.send ?? sendPush;
  try {
    const outcome = await send(subscription, JSON.stringify(message), vapid, { ttl: TTL_SECONDS, topic: message.tag, urgency: message.quiet ? "normal" : "high" });
    if (outcome === "gone") await deps.db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id));
    else if (outcome === "sent") await deps.db.update(pushSubscriptions).set({ lastSentAt: deps.now() }).where(eq(pushSubscriptions.id, subscription.id));
    else console.error(JSON.stringify({ event: "push_failed", subscription: subscription.id }));
  } catch (error) {
    console.error(JSON.stringify({ event: "push_failed", subscription: subscription.id, error: String(error) }));
  }
}

async function messageOf(delivery: Delivery): Promise<PushMessage> {
  return {
    title: `${delivery.about} · ${delivery.rendered.title}`,
    body: delivery.rendered.body,
    url: delivery.url,
    tag: await topicOf(delivery.notificationId),
    quiet: delivery.summary,
  };
}

/** A push topic is at most 32 URL-safe characters. */
async function topicOf(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return base64url(digest).slice(0, 32);
}

/** The keys from the environment; without them the app runs, and pushes nothing. */
export function vapidFromEnv(origin: string): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: origin.startsWith("https://") ? origin : "mailto:notifications@gettallyo.com" };
}
