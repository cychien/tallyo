import { CreditCardIcon } from "@hugeicons/core-free-icons";

import type { MemberSummary } from "../../../actions/members.js";
import type { BillingSummary } from "../../../billing/index.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Badge } from "../../components/ui/badge.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Card, CardFooter, SettingsCard } from "../../components/ui/card.js";
import { FormError } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";
import { formatDate, formatNumber } from "../../lib/format.js";
import { usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    updatePayment: "更新付款方式",
    paymentFailed: "扣款沒有成功",
    cause: "{org}上次的扣款沒有成功，Polar 仍會自動重試",
    unlockNotOwner: "只有擁有者可以更新付款方式，付款後報表立刻恢復。",
    unlock: "更新付款方式並扣款成功後，報表、AI 助理和資料收集立刻恢復。",
    factPaymentFailed: "扣款失敗",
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
    askOwner: "請其中一位擁有者更新付款方式。",
  },
  "zh-CN": {
    updatePayment: "更新付款方式",
    paymentFailed: "扣款未成功",
    cause: "{org}上次扣款未成功，Polar 仍会自动重试",
    unlockNotOwner: "只有所有者可以更新付款方式，付款后报表立即恢复。",
    unlock: "更新付款方式并扣款成功后，报表、AI 助手和数据采集立即恢复。",
    factPaymentFailed: "扣款失败",
    factPaused: "报表暂停",
    factDeleted: "数据删除",
    factSites: "网站",
    paused: "报表已暂停",
    body: "{cause}，宽限期已过，报表暂停使用。{unlock}",
    deletes: "数据保留到 {date}，之后将连同组织和网站一起删除，无法恢复。",
    stillAvailable: "组织设置与成员仍可使用",
    orgSettings: "组织设置",
    members: "成员",
    owners: "所有者",
    askOwner: "请其中一位所有者更新付款方式。",
  },
  en: {
    updatePayment: "Update payment method",
    paymentFailed: "Payment failed",
    cause: "{org}'s last payment didn't go through; Polar keeps retrying automatically",
    unlockNotOwner: "Only owners can update the payment method; reports come back as soon as it's paid.",
    unlock: "Once the payment method is updated and the charge succeeds, reports, the AI assistant and data collection come back right away.",
    factPaymentFailed: "Payment failed",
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
    askOwner: "Ask one of the owners to update the payment method.",
  },
});

/**
 * In place of a site's pages once a failed renewal's grace period is over: why the reports are
 * locked, then what unlocks them. An owner fixes the payment method, since Polar still holds the
 * subscription; everyone else sees who can.
 */
export function LockedPage({
  org,
  billing,
  members,
  siteCount,
  isOwner,
}: {
  readonly org: { readonly name: string };
  readonly billing: BillingSummary;
  readonly members: readonly MemberSummary[];
  readonly siteCount: number;
  readonly isOwner: boolean;
}) {
  return (
    <div className="mx-auto grid w-full max-w-[880px] gap-5">
      <LockedHero org={org} billing={billing} siteCount={siteCount} isOwner={isOwner} />
      {isOwner ? null : <Owners owners={members.filter((member) => member.role === "owner")} fix={m("askOwner")} />}
    </div>
  );
}

function LockedHero({ org, billing, siteCount, isOwner }: { readonly org: { readonly name: string }; readonly billing: BillingSummary; readonly siteCount: number; readonly isOwner: boolean }) {
  const portal = usePortal();
  const facts = [
    ...(billing.unpaidSince ? [{ label: m("factPaymentFailed"), value: formatDate(billing.unpaidSince) }] : []),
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
        <h3 className="mt-2.5 text-26 font-semibold tracking-[-0.02em] text-ink">{m("paymentFailed")}</h3>
        <p className="mt-1.5 max-w-[560px] text-13 leading-[21px] text-mute">
          {m("body", { cause: m("cause", { org: org.name }), unlock: isOwner ? m("unlock") : m("unlockNotOwner") })}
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
        {isOwner && billing.canManageInPortal ? (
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
