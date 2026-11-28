import type { OrgId } from "../tenancy/index.js";
import { type BillingCurrency, type PlanId, PLANS } from "./plans.js";

/**
 * - trialing: the app's own 14-day trial, no card, no Polar subscription (D4).
 * - free: the Free plan, for as long as the org likes, in months the app itself renews.
 * - active / past_due: a Polar subscription; past_due keeps collecting while Polar retries payment.
 * A trial that ends and a subscription that ends both move to free.
 */
export type BillingStatus = "trialing" | "free" | "active" | "past_due";
export type StopReason = "over_quota";
/** What the owners were told about an unpaid org: its reports lock soon, they have locked, or the org is about to be deleted. */
export type LockNotice = "warning" | "locked" | "deleting";
const NOTICE_ORDER: readonly LockNotice[] = ["warning", "locked", "deleting"];

/** How long before a trial ends the owners are reminded to choose a plan. */
export const TRIAL_REMINDER_DAYS = 3;
/** Days an org keeps its reports after it stops paying; then they lock until someone pays. */
export const GRACE_DAYS = 7;
/** How long before the lock the owners are warned. */
export const LOCK_WARNING_DAYS = 2;
/** Days an org keeps its data after it stops paying; then the org and all its data are deleted. */
export const DELETE_AFTER_DAYS = 90;
/** The owners are told this long before the deletion, and it never comes sooner after they were told. */
export const DELETION_WARNING_DAYS = 7;
const DAY = 86_400_000;

export interface BillingAccount {
  readonly orgId: OrgId;
  readonly status: BillingStatus;
  readonly planId: PlanId;
  readonly trialEndsAt: Date | null;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly cancelAtPeriodEnd: boolean;
  readonly collecting: boolean;
  readonly stopReason: StopReason | null;
  readonly stopNotifiedFor: Date | null;
  readonly unpaidSince: Date | null;
}

export interface Verdict {
  readonly collecting: boolean;
  readonly stopReason: StopReason | null;
}

/**
 * The whole collection policy, pure (D3): stop when the period's events reach the plan's limit.
 * Usage is events received since `periodStart`, by time of receipt, exact from the period's first
 * instant (usage.ts).
 */
export function decide(account: Pick<BillingAccount, "planId">, usage: number): Verdict {
  if (usage >= PLANS[account.planId].monthlyEvents) return { collecting: false, stopReason: "over_quota" };
  return { collecting: true, stopReason: null };
}

/** What a billing account holds while on the Free plan, for the month from `start`. */
export function freeTerms(start: Date) {
  return {
    status: "free",
    planId: "free",
    trialEndsAt: null,
    periodStart: start,
    periodEnd: monthAfter(start),
    cancelAtPeriodEnd: false,
    unpaidSince: null,
  } as const satisfies Partial<BillingAccount>;
}

/**
 * The start of the free month the account should be in by `now` and is not yet: the end of a trial
 * that ran out, or the latest renewal of a free month that ended. Null while neither has come.
 */
export function freeMonthDue(account: Pick<BillingAccount, "status" | "trialEndsAt" | "periodEnd">, now: Date): Date | null {
  const from = account.status === "trialing" ? account.trialEndsAt : account.status === "free" ? account.periodEnd : null;
  if (from === null || now < from) return null;
  let start = from;
  for (let next = monthAfter(start); next <= now; next = monthAfter(start)) start = next;
  return start;
}

/** The same day and time a month later, or the month's last day when it has no such day. */
function monthAfter(at: Date): Date {
  const next = new Date(at);
  next.setUTCMonth(at.getUTCMonth() + 1);
  if (next.getUTCDate() !== at.getUTCDate()) next.setUTCDate(0);
  return next;
}

/** The trial end the owners should be reminded of by `now`: within TRIAL_REMINDER_DAYS of it and not yet past it. */
export function trialReminderDue(account: Pick<BillingAccount, "status" | "trialEndsAt">, now: Date): Date | null {
  const end = account.trialEndsAt;
  if (account.status !== "trialing" || end === null || now >= end) return null;
  return end.getTime() - now.getTime() <= TRIAL_REMINDER_DAYS * DAY ? end : null;
}

/**
 * When the org stopped paying for the subscription it still has: when its renewal failed. Null on
 * the trial, on Free and while it pays. Running over the plan's limit is not unpaid: collection
 * stops, reports stay open.
 */
export function unpaidSince(account: Pick<BillingAccount, "status" | "unpaidSince" | "periodEnd">): Date | null {
  return account.status === "past_due" ? (account.unpaidSince ?? account.periodEnd) : null;
}

type Unpaid = Pick<BillingAccount, "status" | "unpaidSince" | "periodEnd">;

/** The end of the grace period after the org stopped paying, when its reports lock; null while it pays. */
export function graceEndsAt(account: Unpaid): Date | null {
  const since = unpaidSince(account);
  return since === null ? null : new Date(since.getTime() + GRACE_DAYS * DAY);
}

/** Reports, the agent's site tools and API key reads are refused once the grace period is over. */
export function isLocked(account: Unpaid, now: Date): boolean {
  const end = graceEndsAt(account);
  return end !== null && now >= end;
}

/**
 * What the owners should have been told by `now`: nothing yet, a warning in the last days of grace,
 * that it locked, or that the org is about to be deleted.
 */
export function lockNoticeDue(account: Unpaid, now: Date): { readonly graceEndsAt: Date; readonly notice: LockNotice } | null {
  const end = graceEndsAt(account);
  if (end === null) return null;
  const deletion = end.getTime() + (DELETE_AFTER_DAYS - GRACE_DAYS) * DAY;
  if (now.getTime() >= deletion - DELETION_WARNING_DAYS * DAY) return { graceEndsAt: end, notice: "deleting" };
  if (now >= end) return { graceEndsAt: end, notice: "locked" };
  return end.getTime() - now.getTime() <= LOCK_WARNING_DAYS * DAY ? { graceEndsAt: end, notice: "warning" } : null;
}

/** Whether the owners were already told `notice` (or a later one) for the grace period ending at `graceEnd`. */
export function noticeSent(told: LockTold, due: { readonly graceEndsAt: Date; readonly notice: LockNotice }): boolean {
  return (
    told.lockNotice !== null &&
    told.lockNoticeFor?.getTime() === due.graceEndsAt.getTime() &&
    NOTICE_ORDER.indexOf(told.lockNotice) >= NOTICE_ORDER.indexOf(due.notice)
  );
}

/** The last lock notice the owners got: for which grace end, which notice, and when. */
export interface LockTold {
  readonly lockNoticeFor: Date | null;
  readonly lockNotice: LockNotice | null;
  readonly lockNoticeAt: Date | null;
}

/**
 * When an unpaid org is deleted: DELETE_AFTER_DAYS after it stopped paying, but never sooner than
 * DELETION_WARNING_DAYS after its owners were told, counting from `now` until they are. Null while it pays.
 */
export function deletesAt(account: Unpaid & LockTold, now: Date): Date | null {
  const end = graceEndsAt(account);
  if (end === null) return null;
  const scheduled = end.getTime() + (DELETE_AFTER_DAYS - GRACE_DAYS) * DAY;
  const told = noticeSent(account, { graceEndsAt: end, notice: "deleting" }) && account.lockNoticeAt !== null ? account.lockNoticeAt.getTime() : now.getTime();
  return new Date(Math.max(scheduled, told + DELETION_WARNING_DAYS * DAY));
}

/** Whether the org is due for deletion: its date has come, and its owners were told at least DELETION_WARNING_DAYS before. */
export function deletionDue(account: Unpaid & LockTold, now: Date): boolean {
  const end = graceEndsAt(account);
  if (end === null || !noticeSent(account, { graceEndsAt: end, notice: "deleting" })) return false;
  return now >= deletesAt(account, now)!;
}

/** What Polar says about a subscription, parsed from a webhook payload into Tallyo's terms. */
export interface SubscriptionSnapshot {
  readonly orgId: OrgId;
  readonly customerId: string;
  readonly subscriptionId: string;
  readonly planId: PlanId;
  /** What Polar charges the subscription in; null for a currency the plans are not priced in. */
  readonly currency: BillingCurrency | null;
  /** `canceled` is a subscription that was revoked or ran out: the org moves to Free. */
  readonly status: "active" | "past_due" | "canceled";
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly cancelAtPeriodEnd: boolean;
  /** Polar's modified_at in ms; only a newer snapshot changes the account. */
  readonly version: number;
}
