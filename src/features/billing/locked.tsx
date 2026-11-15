import { CreditCardIcon } from "@hugeicons/core-free-icons";

import type { MemberSummary } from "../../../actions/members.js";
import type { PlanSummary } from "../../../actions/billing.js";
import type { BillingSummary } from "../../../billing/index.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Badge } from "../../components/ui/badge.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Card, CardFooter, SettingsCard } from "../../components/ui/card.js";
import { FormError } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";
import { formatDate, formatNumber } from "../../lib/format.js";
import { PlanPicker } from "./plans.js";
import { usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    updatePayment: "更新付款方式",
    choosePlan: "選擇方案",
    trialEnded: "試用已結束",
    paymentFailed: "扣款沒有成功",
    subscriptionEnded: "訂閱已結束",
    causeTrial: "{org}的 14 天試用已結束",
    causePastDue: "{org}上次的扣款沒有成功，Polar 仍會自動重試",
    causeEnded: "{org}的訂閱已結束",
    unlockNotOwnerPayment: "只有擁有者可以更新付款方式，付款後報表立刻恢復。",
    unlockNotOwnerPlan: "只有擁有者可以選擇方案，付款後報表立刻恢復。",
    unlockPastDue: "更新付款方式並扣款成功後，報表、AI 助理和資料收集立刻恢復。",
    unlockPlan: "選擇方案後，報表、AI 助理和資料收集立刻恢復。",
    factTrialEnded: "試用結束",
    factPaymentFailed: "扣款失敗",
    factEnded: "訂閱結束",
    factPaused: "報表暫停",
    factDeleted: "資料刪除",
    factSites: "網站",
    paused: "報表已暫停",
    body: "{cause}，寬限期已過，報表暫停使用。{unlock}",
    deletes: "資料保留到 {date}，之後會連同組織和網站一起刪除，無法復原。",
    stillAvailable: "組織設定與成員仍可使用",
    orgSettings: "組織設定",
    members: "成員",
    owners: "擁有者",
    askOwnerPayment: "請其中一位擁有者更新付款方式。",
    askOwnerPlan: "請其中一位擁有者選擇方案。",
  },
  en: {
    updatePayment: "Update payment method",
    choosePlan: "Choose a plan",
    trialEnded: "Trial ended",
    paymentFailed: "Payment failed",
    subscriptionEnded: "Subscription ended",
    causeTrial: "{org}'s 14-day trial has ended",
    causePastDue: "{org}'s last payment didn't go through; Polar keeps retrying automatically",
    causeEnded: "{org}'s subscription has ended",
    unlockNotOwnerPayment: "Only owners can update the payment method; reports come back as soon as it's paid.",
    unlockNotOwnerPlan: "Only owners can choose a plan; reports come back as soon as it's paid.",
    unlockPastDue: "Once the payment method is updated and the charge succeeds, reports, the AI assistant and data collection come back right away.",
    unlockPlan: "Once you choose a plan, reports, the AI assistant and data collection come back right away.",
    factTrialEnded: "Trial ended",
    factPaymentFailed: "Payment failed",
    factEnded: "Subscription ended",
    factPaused: "Reports paused",
    factDeleted: "Data deleted",
    factSites: "Sites",
    paused: "Reports paused",
    body: "{cause}, and the grace period is over, so reports are paused. {unlock}",
    deletes: " Data is kept until {date}; after that it's deleted along with the organization and its sites, and can't be recovered.",
    stillAvailable: "Organization settings and members are still available",
    orgSettings: "Organization settings",
    members: "Members",
    owners: "Owners",
    askOwnerPayment: "Ask one of the owners to update the payment method.",
    askOwnerPlan: "Ask one of the owners to choose a plan.",
  },
});

/**
 * In place of a site's pages once the unpaid grace period is over: why the reports are locked,
 * then what unlocks them. An owner picks a plan (or, after a failed renewal, fixes the payment
 * method, since Polar still holds the subscription); everyone else sees who can.
 */
export function LockedPage({
  org,
  billing,
  plans,
  members,
  siteCount,
  isOwner,
}: {
  readonly org: { readonly name: string };
  readonly billing: BillingSummary;
  readonly plans: readonly PlanSummary[];
  readonly members: readonly MemberSummary[];
  readonly siteCount: number;
  readonly isOwner: boolean;
}) {
  const pastDue = billing.status === "past_due";
  return (
    <div className="mx-auto grid w-full max-w-[880px] gap-5">
      <LockedHero org={org} billing={billing} siteCount={siteCount} isOwner={isOwner} />
      {!isOwner ? <Owners owners={members.filter((member) => member.role === "owner")} fix={pastDue ? m("askOwnerPayment") : m("askOwnerPlan")} /> : pastDue ? null : <PlanPicker plans={plans} limits={billing.limits} pace={null} isOwner />}
    </div>
  );
}

function LockedHero({ org, billing, siteCount, isOwner }: { readonly org: { readonly name: string }; readonly billing: BillingSummary; readonly siteCount: number; readonly isOwner: boolean }) {
  const portal = usePortal();
  const pastDue = billing.status === "past_due";
  const stopped = billing.status === "trialing" ? (billing.trialEndsAt ?? billing.unpaidSince) : billing.unpaidSince;
  const title = billing.status === "trialing" ? m("trialEnded") : pastDue ? m("paymentFailed") : m("subscriptionEnded");
  const cause =
    billing.status === "trialing"
      ? m("causeTrial", { org: org.name })
      : pastDue
        ? m("causePastDue", { org: org.name })
        : m("causeEnded", { org: org.name });
  const unlock = !isOwner
    ? pastDue
      ? m("unlockNotOwnerPayment")
      : m("unlockNotOwnerPlan")
    : pastDue
      ? m("unlockPastDue")
      : m("unlockPlan");
  const facts = [
    ...(stopped ? [{ label: billing.status === "trialing" ? m("factTrialEnded") : pastDue ? m("factPaymentFailed") : m("factEnded"), value: formatDate(stopped) }] : []),
    ...(billing.graceEndsAt ? [{ label: m("factPaused"), value: formatDate(billing.graceEndsAt) }] : []),
    ...(billing.deletesAt ? [{ label: m("factDeleted"), value: formatDate(billing.deletesAt) }] : []),
    { label: m("factSites"), value: formatNumber(siteCount) },
  ];
  return (
    <Card>
      <div className="py-[22px] pr-[22px] pl-6">
        <Badge tone="red" dot>
          {m("paused")}
        </Badge>
        <h3 className="mt-2.5 text-26 font-semibold tracking-[-0.02em] text-ink">{title}</h3>
        <p className="mt-1.5 max-w-[560px] text-13 leading-[21px] text-mute">
          {m("body", { cause, unlock })}
          {billing.deletesAt ? m("deletes", { date: formatDate(billing.deletesAt) }) : null}
        </p>
        <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-3">
          {facts.map((fact) => (
            <div key={fact.label} className="grid gap-0.5">
              <dt className="text-12 text-mute-2">{fact.label}</dt>
              <dd className="text-14 font-medium text-ink">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {portal.error ? (
          <div className="mt-3">
            <FormError error={portal.error} />
          </div>
        ) : null}
      </div>
      <CardFooter className="gap-1 pl-6">
        {isOwner && pastDue && billing.canManageInPortal ? (
          <Button variant="primary" icon={CreditCardIcon} onClick={() => portal.open("locked")} disabled={portal.pending} loading={portal.opening("locked")} className="mr-auto">
            {m("updatePayment")}
          </Button>
        ) : (
          <span className="mr-auto">{m("stillAvailable")}</span>
        )}
        <ButtonLink to="/settings/org" variant="ghost" size="sm">
          {m("orgSettings")}
        </ButtonLink>
        <ButtonLink to="/settings/members" variant="ghost" size="sm">
          {m("members")}
        </ButtonLink>
      </CardFooter>
    </Card>
  );
}

function Owners({ owners, fix }: { readonly owners: readonly MemberSummary[]; readonly fix: string }) {
  return (
    <SettingsCard title={m("owners")} description={fix}>
      <ul className="-mx-5 -mt-1 -mb-5 border-t border-line-2">
        {owners.map((owner) => (
          <li key={owner.userId} className="flex min-h-[60px] items-center gap-3 border-b border-line-2 py-2 pr-5 pl-6 last:border-b-0">
            <Avatar kind="person" name={owner.name} seed={owner.userId} image={owner.image} size={32} />
            <div className="min-w-0">
              <b className="block truncate text-13.5 font-medium text-ink">{owner.name}</b>
              <small className="mt-px block truncate text-12 text-mute-2">{owner.email}</small>
            </div>
          </li>
        ))}
      </ul>
    </SettingsCard>
  );
}
