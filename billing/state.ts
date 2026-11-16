import type { OrgId } from "../tenancy/index.js";
import { type BillingCurrency, type PlanId, PLANS } from "./plans.js";

/**
 * - trialing: the app's own 14-day trial, no card, no Polar subscription (D4).
 * - active / past_due: a Polar subscription; past_due keeps collecting while Polar retries payment.
 * - canceled: the subscription was revoked or ended; reports stay readable through the grace period (D3).
 */
export type BillingStatus = "trialing" | "active" | "past_due" | "canceled";
export type StopReason = "over_quota" | "trial_ended" | "no_plan";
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
 * The whole collection policy, pure (D3, D4): stop when the period's events reach the plan's
 * limit, when the trial is over, or when there is no plan. Usage is events received since
 * `periodStart`, by time of receipt, exact from the period's first instant (usage.ts).
 */
export function decide(account: BillingAccount, usage: number, now: Date): Verdict {
  if (account.status === "canceled") return { collecting: false, stopReason: "no_plan" };
  if (account.status === "trialing" && account.trialEndsAt !== null && now >= account.trialEndsAt) {
    return { collecting: false, stopReason: "trial_ended" };
  }
  if (usage >= PLANS[account.planId].monthlyEvents) return { collecting: false, stopReason: "over_quota" };
  return { collecting: true, stopReason: null };
}

/** The trial end the owners should be reminded of by `now`: within TRIAL_REMINDER_DAYS of it and not yet past it. */
export function trialReminderDue(account: Pick<BillingAccount, "status" | "trialEndsAt">, now: Date): Date | null {
  const end = account.trialEndsAt;
  if (account.status !== "trialing" || end === null || now >= end) return null;
  return end.getTime() - now.getTime() <= TRIAL_REMINDER_DAYS * DAY ? end : null;
}

/**
 * When the org stopped paying: the end of a trial that is over, or when its subscription fell behind
 * on payment or ended. Null while it pays or its trial runs. Running over the plan's limit is not
 * unpaid: collection stops, reports stay open.
 */
export function unpaidSince(account: Pick<BillingAccount, "status" | "trialEndsAt" | "unpaidSince" | "periodEnd">, now: Date): Date | null {
  if (account.status === "active") return null;
  if (account.status === "trialing") return account.trialEndsAt !== null && now >= account.trialEndsAt ? (account.unpaidSince ?? account.trialEndsAt) : null;
  return account.unpaidSince ?? account.periodEnd;
}

/** The end of the grace period after the org stopped paying, when its reports lock; null while it pays. */
export function graceEndsAt(account: Pick<BillingAccount, "status" | "trialEndsAt" | "unpaidSince" | "periodEnd">, now: Date): Date | null {
  const since = unpaidSince(account, now);
  return since === null ? null : new Date(since.getTime() + GRACE_DAYS * DAY);
}

/** Reports, the agent's site tools and API key reads are refused once the grace period is over. */
export function isLocked(account: Pick<BillingAccount, "status" | "trialEndsAt" | "unpaidSince" | "periodEnd">, now: Date): boolean {
  const end = graceEndsAt(account, now);
  return end !== null && now >= end;
}

/**
 * What the owners should have been told by `now`: nothing yet, a warning in the last days of grace,
 * that it locked, or that the org is about to be deleted.
 */
export function lockNoticeDue(account: Pick<BillingAccount, "status" | "trialEndsAt" | "unpaidSince" | "periodEnd">, now: Date): { readonly graceEndsAt: Date; readonly notice: LockNotice } | null {
  const end = graceEndsAt(account, now);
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
export function deletesAt(account: Pick<BillingAccount, "status" | "trialEndsAt" | "unpaidSince" | "periodEnd"> & LockTold, now: Date): Date | null {
  const end = graceEndsAt(account, now);
  if (end === null) return null;
  const scheduled = end.getTime() + (DELETE_AFTER_DAYS - GRACE_DAYS) * DAY;
  const told = noticeSent(account, { graceEndsAt: end, notice: "deleting" }) && account.lockNoticeAt !== null ? account.lockNoticeAt.getTime() : now.getTime();
  return new Date(Math.max(scheduled, told + DELETION_WARNING_DAYS * DAY));
}

/** Whether the org is due for deletion: its date has come, and its owners were told at least DELETION_WARNING_DAYS before. */
export function deletionDue(account: Pick<BillingAccount, "status" | "trialEndsAt" | "unpaidSince" | "periodEnd"> & LockTold, now: Date): boolean {
  const end = graceEndsAt(account, now);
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
  readonly status: Exclude<BillingStatus, "trialing">;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly cancelAtPeriodEnd: boolean;
  /** Polar's modified_at in ms; only a newer snapshot changes the account. */
  readonly version: number;
}
