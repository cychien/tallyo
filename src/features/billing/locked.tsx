import { CreditCardIcon } from "@hugeicons/core-free-icons";

import type { MemberSummary } from "../../../actions/members.js";
import type { PlanSummary } from "../../../actions/billing.js";
import type { BillingSummary } from "../../../billing/index.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Badge } from "../../components/ui/badge.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Card, CardFooter, SettingsCard } from "../../components/ui/card.js";
import { FormError } from "../../components/ui/field.js";
import { formatDate, formatNumber } from "../../lib/format.js";
import { PlanPicker } from "./plans.js";
import { usePortal } from "./redirects.js";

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
      {!isOwner ? <Owners owners={members.filter((member) => member.role === "owner")} fix={pastDue ? "更新付款方式" : "選擇方案"} /> : pastDue ? null : <PlanPicker plans={plans} limits={billing.limits} pace={null} isOwner />}
    </div>
  );
}

function LockedHero({ org, billing, siteCount, isOwner }: { readonly org: { readonly name: string }; readonly billing: BillingSummary; readonly siteCount: number; readonly isOwner: boolean }) {
  const portal = usePortal();
  const pastDue = billing.status === "past_due";
  const stopped = billing.status === "trialing" ? (billing.trialEndsAt ?? billing.unpaidSince) : billing.unpaidSince;
  const title = billing.status === "trialing" ? "試用已結束" : pastDue ? "扣款沒有成功" : "訂閱已結束";
  const cause =
    billing.status === "trialing"
      ? `${org.name}的 14 天試用已結束`
      : pastDue
        ? `${org.name}上次的扣款沒有成功，Polar 仍會自動重試`
        : `${org.name}的訂閱已結束`;
  const unlock = !isOwner
    ? `只有擁有者可以${pastDue ? "更新付款方式" : "選擇方案"}，付款後報表立刻恢復。`
    : pastDue
      ? "更新付款方式並扣款成功後，報表、AI 助理和資料收集立刻恢復。"
      : "選擇方案後，報表、AI 助理和資料收集立刻恢復。";
  const facts = [
    ...(stopped ? [{ label: billing.status === "trialing" ? "試用結束" : pastDue ? "扣款失敗" : "訂閱結束", value: formatDate(stopped) }] : []),
    ...(billing.graceEndsAt ? [{ label: "報表暫停", value: formatDate(billing.graceEndsAt) }] : []),
    ...(billing.deletesAt ? [{ label: "資料刪除", value: formatDate(billing.deletesAt) }] : []),
    { label: "網站", value: formatNumber(siteCount) },
  ];
  return (
    <Card>
      <div className="py-[22px] pr-[22px] pl-6">
        <Badge tone="red" dot>
          報表已暫停
        </Badge>
        <h3 className="mt-2.5 text-26 font-semibold tracking-[-0.02em] text-ink">{title}</h3>
        <p className="mt-1.5 max-w-[560px] text-13 leading-[21px] text-mute">
          {cause}，寬限期已過，報表暫停使用。{unlock}
          {billing.deletesAt ? `資料保留到 ${formatDate(billing.deletesAt)}，之後會連同組織和網站一起刪除，無法復原。` : null}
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
            更新付款方式
          </Button>
        ) : (
          <span className="mr-auto">組織設定與成員仍可使用</span>
        )}
        <ButtonLink to="/settings/org" variant="ghost" size="sm">
          組織設定
        </ButtonLink>
        <ButtonLink to="/settings/members" variant="ghost" size="sm">
          成員
        </ButtonLink>
      </CardFooter>
    </Card>
  );
}

function Owners({ owners, fix }: { readonly owners: readonly MemberSummary[]; readonly fix: string }) {
  return (
    <SettingsCard title="擁有者" description={`請其中一位擁有者${fix}。`}>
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
