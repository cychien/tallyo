import { Cancel01Icon, CheckmarkCircle02Icon, Clock01Icon, SquareLock02Icon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { Icon } from "../../components/icon.js";
import { Avatar } from "../../components/ui/avatar.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { ROLE_LABELS, type Role } from "../../lib/roles.js";
import { ArtCard, ArtSection, ArtStage, Glass, GridArt, PreviewRow } from "./art.js";

const m = messages({
  "zh-TW": {
    invitedBy: "{name} 邀請你加入",
    invited: "你受邀加入",
    viewerCan: "的報表與已存報表，也可以問 Tallyo",
    adminCan: "的報表，也能新增網站、管理目標與邀請成員",
    ownerCan: "的報表，也能管理成員、帳單與整個組織",
    summarySites: "你會以{role}加入，能看組織裡 {n} 個網站{can}。",
    summaryAll: "你會以{role}加入，能看組織裡所有網站{can}。",
    signedIn: "目前登入",
    matches: "與邀請相符",
    mismatch: "與邀請不符",
    org: "組織",
    sitesYouSee: "你可以看的網站",
    moreSites: "還有 {n} 個網站",
  },
  "zh-CN": {
    invitedBy: "{name} 邀请你加入",
    invited: "你受邀加入",
    viewerCan: "的报表与已保存报表，也可以问 Tallyo",
    adminCan: "的报表，也能添加网站、管理目标与邀请成员",
    ownerCan: "的报表，也能管理成员、账单与整个组织",
    summarySites: "你将以{role}身份加入，可以查看组织里 {n} 个网站{can}。",
    summaryAll: "你将以{role}身份加入，可以查看组织里所有网站{can}。",
    signedIn: "当前登录",
    matches: "与邀请相符",
    mismatch: "与邀请不符",
    org: "组织",
    sitesYouSee: "你可以查看的网站",
    moreSites: "还有 {n} 个网站",
  },
  en: {
    invitedBy: "{name} invited you to join",
    invited: "You're invited to join",
    viewerCan: ", including saved reports, and you can ask Tallyo",
    adminCan: ", and you can add sites, manage goals and invite members",
    ownerCan: ", and you can manage members, billing and the whole organization",
    summarySites: { one: "You'll join as {role} and can see the reports of {n} site in the organization{can}.", other: "You'll join as {role} and can see the reports of {n} sites in the organization{can}." },
    summaryAll: "You'll join as {role} and can see the reports of every site in the organization{can}.",
    signedIn: "Signed in as",
    matches: "Matches the invitation",
    mismatch: "Doesn't match the invitation",
    org: "Organization",
    sitesYouSee: "Sites you can see",
    moreSites: { one: "{n} more site", other: "{n} more sites" },
  },
});

export interface InvitationView {
  readonly status: "valid" | "expired" | "used" | "invalid";
  readonly email: string | null;
  readonly role: Role | null;
  readonly expiresAt: string | null;
  readonly org: { readonly name: string; readonly avatar: string | null } | null;
  readonly invitedByName: string | null;
  readonly sites: readonly { readonly name: string; readonly domain: string; readonly avatar: string | null }[];
}

/** The organization's mark, who invited you, and its name, as an invitation opens. */
export function InviteHeader({ invitation }: { readonly invitation: InvitationView }) {
  const org = invitation.org!;
  return (
    <>
      <Avatar kind="org" name={org.name} image={org.avatar} size={52} className="!rounded-[15px] !text-22" />
      <div className="mt-[22px] flex items-center gap-2 text-13.5 text-mute">
        {invitation.invitedByName ? (
          <>
            <Avatar kind="person" name={invitation.invitedByName} size={24} className="!bg-tone-green-bg !text-11 !text-tone-green-fg" />
            <span>
              {m.rich("invitedBy", { name: <b className="font-medium text-ink-2">{invitation.invitedByName}</b> })}
            </span>
          </>
        ) : (
          <span>{m("invited")}</span>
        )}
      </div>
      <h1 className="mt-2 text-28 leading-[35px] font-semibold tracking-[-0.02em] break-words text-ink">{org.name}</h1>
    </>
  );
}

const CAN_DO: Readonly<Record<Role, string>> = {
  viewer: m("viewerCan"),
  admin: m("adminCan"),
  owner: m("ownerCan"),
};

export function RoleSummary({ role, sites }: { readonly role: Role; readonly sites: number }) {
  return (
    <>
      {m.rich(sites > 0 ? "summarySites" : "summaryAll", { role: <b className="font-medium text-ink-2">{ROLE_LABELS[role]}</b>, n: sites, count: sites, can: CAN_DO[role] })}
    </>
  );
}

export function InviteLead({ children, className }: { readonly children: ReactNode; readonly className?: string | undefined }) {
  return <p className={cx("mt-2 text-14.5 leading-[23px] text-pretty text-mute", className)}>{children}</p>;
}

/** Who is signed in here, and whether that is the address the invitation went to. */
export function SignedInAs({ email, matches }: { readonly email: string; readonly matches?: boolean | undefined }) {
  return (
    <div className="mt-6 flex items-center gap-[11px] rounded-xl bg-white px-[13px] py-[11px] shadow-card">
      <Avatar kind="person" name={email} size={30} className="!text-12" />
      <div className="min-w-0">
        <small className="block text-12 text-mute-2">{m("signedIn")}</small>
        <b className="block truncate text-13.5 font-medium">{email}</b>
      </div>
      {matches === undefined ? null : matches ? (
        <span className="ml-auto inline-flex flex-none items-center gap-[5px] text-12 font-medium text-[#24604b]">
          <Icon icon={CheckmarkCircle02Icon} size={14} />
          {m("matches")}
        </span>
      ) : (
        <span className="ml-auto inline-flex flex-none items-center gap-[5px] text-12 font-medium text-danger">
          <Icon icon={Cancel01Icon} size={14} />
          {m("mismatch")}
        </span>
      )}
    </div>
  );
}

export function ExpiredMark() {
  return (
    <span className="grid size-11 place-items-center rounded-[13px] bg-well text-mute">
      <Icon icon={Clock01Icon} size={22} />
    </span>
  );
}

export function InviteNote({ children }: { readonly children: ReactNode }) {
  return <p className="mt-[18px] text-center text-12.5 leading-[20px] text-mute-2 [&_a]:font-medium [&_a]:text-brand [&_a:hover]:underline [&_a]:underline-offset-2">{children}</p>;
}

/** The invited address, shown in the sign-up form but not editable. */
export function LockedEmail({ email }: { readonly email: string }) {
  return (
    <div className="flex h-10 items-center gap-2 rounded-field bg-[#faf9f6] px-[13px] text-14 text-mute shadow-field">
      <span className="min-w-0 flex-1 truncate">{email}</span>
      <Icon icon={SquareLock02Icon} size={14} className="text-faint" />
    </div>
  );
}

/** The organization and the sites the invitation opens, from the invitation itself. */
export function InviteArt({ invitation }: { readonly invitation: InvitationView }) {
  const org = invitation.status === "valid" ? invitation.org : null;
  return (
    <GridArt compare={false}>
      {org ? (
        <ArtStage width={440}>
          <Glass>
            <ArtCard className="flex items-center gap-3 px-4 py-3.5">
              <Avatar kind="org" name={org.name} image={org.avatar} size={38} className="!rounded-[11px] !text-16" />
              <div className="min-w-0">
                <b className="block truncate text-15 font-medium">{org.name}</b>
                <small className="mt-px block text-12 text-mute-2">{m("org")}</small>
              </div>
            </ArtCard>
            {invitation.sites.length > 0 ? (
              <ArtCard className="mt-1.5">
                <ArtSection label={m("sitesYouSee")} count={invitation.sites.length} />
                {invitation.sites.slice(0, 6).map((site) => (
                  <PreviewRow key={site.domain + site.name} lead={<Avatar kind="site" name={site.name} seed={site.domain} image={site.avatar} size={28} className="!rounded-md !text-12" />} name={site.name} sub={site.domain} />
                ))}
                {invitation.sites.length > 6 ? <p className="px-4 pb-[13px] text-12 text-mute-2">{m("moreSites", { n: invitation.sites.length - 6 })}</p> : null}
              </ArtCard>
            ) : null}
          </Glass>
        </ArtStage>
      ) : null}
    </GridArt>
  );
}
