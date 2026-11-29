import { ensureActionQueryData, useActionQuery } from "@parlor/client/react";
import { redirect } from "@tanstack/react-router";

import type { BillingSummary } from "../../../billing/index.js";
import { messages } from "../../i18n/index.js";
import { activeOrg } from "../../org.js";
import { clock, monthDay } from "../settings/dates.js";
import { daysUntil } from "./pace.js";

const m = messages({
  "zh-TW": { today: "今天 {time} 之後", tomorrow: "明天 {time} 之後", inDays: "{n} 天後 ({date} {time})" },
  "zh-CN": { today: "今天 {time} 之后", tomorrow: "明天 {time} 之后", inDays: "{n} 天后（{date} {time}）" },
  en: { today: "after {time} today", tomorrow: "after {time} tomorrow", inDays: { one: "in {n} day ({date} {time})", other: "in {n} days ({date} {time})" } },
});

type Lockable = Pick<BillingSummary, "locked" | "graceEndsAt">;

/** Whether the org's reports are locked now; a summary read before the grace period ran out still counts. */
export function lockedNow(billing: Lockable, now: number): boolean {
  return billing.locked || (billing.graceEndsAt !== null && now >= Date.parse(billing.graceEndsAt));
}

/** The current org's lock, false until its billing is known. */
export function useLocked(): boolean {
  const billing = useActionQuery("getBilling", {});
  return billing.data ? lockedNow(billing.data, Date.now()) : false;
}

/** When the grace period ends, said the way a deadline is: "5 天後 (11/24 16:20)", "明天 16:20 之後", "今天 16:20 之後". */
export function lockDeadline(graceEndsAt: string, now: number): string {
  const end = new Date(graceEndsAt);
  const today = new Date(now);
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (sameDay(end, today)) return m("today", { time: clock(graceEndsAt) });
  if (sameDay(end, tomorrow)) return m("tomorrow", { time: clock(graceEndsAt) });
  return m("inDays", { n: daysUntil(graceEndsAt, now), date: monthDay(graceEndsAt), time: clock(graceEndsAt) });
}

/**
 * A site's pages, once the org's reports lock, give way to the page that says why and how to pay;
 * for an owner of an org over its plan's limits, to the page that chooses what to keep.
 */
export async function redirectIfLocked(context: Parameters<typeof ensureActionQueryData>[0]): Promise<void> {
  const [billing, orgs] = await Promise.all([ensureActionQueryData(context, "getBilling", {}).catch(() => null), ensureActionQueryData(context, "listMyOrgs", {}).catch(() => null)]);
  if (!billing) return;
  if (lockedNow(billing, Date.now())) throw redirect({ to: "/locked", replace: true });
  const org = orgs?.find((candidate) => candidate.id === activeOrg()) ?? orgs?.[0];
  if (billing.fit.over && org?.role === "owner") throw redirect({ to: "/fit-plan", replace: true });
}
