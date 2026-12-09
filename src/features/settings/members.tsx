import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { Cancel01Icon, CheckmarkCircle02Icon, SquareLock02Icon, Mail01Icon, MoreHorizontalIcon } from "@hugeicons/core-free-icons";
import { type FormEvent, type ReactNode, useId, useState } from "react";

import type { MemberSummary } from "../../../actions/members.js";
import { Icon } from "../../components/icon.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Button } from "../../components/ui/button.js";
import { SettingsCard } from "../../components/ui/card.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { toast } from "../../components/ui/toast.js";
import { Notice } from "../../components/ui/feedback.js";
import { Field, FormError, Input } from "../../components/ui/field.js";
import { Menu, MenuItem, MenuSeparator, Tooltip } from "../../components/ui/overlay.js";
import { Select } from "../../components/ui/select.js";
import { messages, t } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";
import { errorMessage, formatDate } from "../../lib/format.js";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type Role } from "../../lib/roles.js";
import { canAdmin, useCurrentOrg } from "../../lib/active-org.js";
import { isFull, limitHolder } from "../billing/limits.js";
import { UpgradeDialog } from "../billing/upgrade-dialog.js";
import { monthDay } from "./dates.js";

const m = messages({
  "zh-TW": {
    alreadyMember: "這個 Email 已經是成員了",
    alreadyInvited: "已經邀請過這個 Email，要重寄請先撤回原本的邀請",
    sent: "已寄出邀請",
    invite: "邀請成員",
    inviteBody: "對方會收到一封 Email，點信裡的連結就能加入。連結 7 天後失效。",
    inviteSeats: "{holder}最多 {n} 位成員，待接受的邀請也算在內。",
    role: "角色",
    send: "寄出邀請",
    ownersOnlyInvite: "只有擁有者可以邀請擁有者。",
    ownersOnlyChange: "只有擁有者可以變更擁有者的角色",
    lastOwner: "組織至少要留一位擁有者",
    lastOwnerNote: "組織至少要留一位擁有者。",
    membersCount: "成員 · {n}",
    member: "成員",
    joined: "加入日期",
    you: "(你)",
    roleOf: "{name} 的角色",
    joinedOn: "{date} 加入",
    moreFor: "{name} 的更多動作",
    copyEmail: "複製 Email",
    remove: "移出組織",
    removeTitle: "把{name}移出組織？",
    removeBody: "{email} 會立刻失去這個組織所有網站的存取，要回來得重新邀請。",
    pendingCount: "待接受的邀請 · {n}",
    expires: "到期",
    waiting: "等待接受 · {by}",
    invitedBy: "邀請人 {name}",
    invitedByKey: "由 API 金鑰邀請",
    expiresOn: "{date} 到期",
    revoke: "撤回",
  },
  "zh-CN": {
    alreadyMember: "该邮箱已经是成员",
    alreadyInvited: "已邀请过该邮箱，如需重新发送，请先撤回原来的邀请",
    sent: "已发出邀请",
    invite: "邀请成员",
    inviteBody: "对方会收到一封邮件，点击邮件中的链接即可加入。链接 7 天后失效。",
    inviteSeats: "{holder}最多 {n} 位成员，待接受的邀请也计算在内。",
    role: "角色",
    send: "发出邀请",
    ownersOnlyInvite: "只有所有者可以邀请所有者。",
    ownersOnlyChange: "只有所有者可以更改所有者的角色",
    lastOwner: "组织至少要留一位所有者",
    lastOwnerNote: "组织至少要留一位所有者。",
    membersCount: "成员 · {n}",
    member: "成员",
    joined: "加入日期",
    you: "（你）",
    roleOf: "{name} 的角色",
    joinedOn: "{date} 加入",
    moreFor: "{name} 的更多操作",
    copyEmail: "复制邮箱",
    remove: "移出组织",
    removeTitle: "把{name}移出组织？",
    removeBody: "{email} 将立即失去该组织下所有网站的访问权限，之后需重新邀请才能加入。",
    pendingCount: "待接受的邀请 · {n}",
    expires: "到期",
    waiting: "等待接受 · {by}",
    invitedBy: "邀请人 {name}",
    invitedByKey: "由 API 密钥邀请",
    expiresOn: "{date} 到期",
    revoke: "撤回",
  },
  en: {
    alreadyMember: "This email is already a member",
    alreadyInvited: "This email was already invited. To resend, revoke the original invitation first",
    sent: "Invitation sent",
    invite: "Invite members",
    inviteBody: "They'll get an email and can join by clicking its link. The link expires after 7 days.",
    inviteSeats: " {holder} allows up to {n} members, pending invitations included.",
    role: "Role",
    send: "Send invitation",
    ownersOnlyInvite: "Only owners can invite owners.",
    ownersOnlyChange: "Only owners can change an owner's role",
    lastOwner: "An organization needs at least one owner",
    lastOwnerNote: "An organization needs at least one owner.",
    membersCount: "Members · {n}",
    member: "Member",
    joined: "Joined",
    you: " (you)",
    roleOf: "{name}'s role",
    joinedOn: "Joined {date}",
    moreFor: "More actions for {name}",
    copyEmail: "Copy email",
    remove: "Remove from organization",
    removeTitle: "Remove {name} from the organization?",
    removeBody: "{email} immediately loses access to every site in this organization and needs a new invitation to come back.",
    pendingCount: "Pending invitations · {n}",
    expires: "Expires",
    waiting: "Pending · {by}",
    invitedBy: "invited by {name}",
    invitedByKey: "invited with an API key",
    expiresOn: "Expires {date}",
    revoke: "Revoke",
  },
});

const ROLES = ["viewer", "admin", "owner"] as const satisfies readonly Role[];

const ROW = "grid grid-cols-[minmax(0,1fr)_112px_36px] items-center gap-3 pr-3 pl-5 @2xl/main:grid-cols-[minmax(0,1fr)_130px_150px_36px]";

function roleOptions(myRole: Role) {
  return ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role], disabled: role === "owner" && myRole !== "owner" }));
}

export function InviteCard() {
  const { role: myRole } = useCurrentOrg();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const invite = useActionMutation("inviteMember");
  const billing = useActionQuery("getBilling", {});
  const seats = billing.data?.limits.members;
  const full = seats !== undefined && isFull(seats);
  const members = useActionQuery("listMembers", {});
  const pending = useActionQuery("listInvitations", {});
  const formId = useId();
  const [paywall, setPaywall] = useState(false);
  const [duplicate, setDuplicate] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (members.data?.some((member) => member.email.toLowerCase() === address)) setDuplicate(m("alreadyMember"));
    else if (pending.data?.some((invitation) => invitation.email === address)) setDuplicate(m("alreadyInvited"));
    else if (full) setPaywall(true);
    else
      invite.mutate(
        { email: email.trim(), role },
        {
          onSuccess: () => {
            setEmail("");
            toast({ title: m("sent") });
          },
        },
      );
  };
  return (
    <SettingsCard
      title={m("invite")}
      description={`${m("inviteBody")}${seats?.max != null ? m("inviteSeats", { holder: limitHolder(billing.data!.plan), n: seats.max }) : ""}${PREVIEW ? ` ${previewOff("email")}` : ""}`}
    >
      <form id={formId} onSubmit={submit} className="grid items-end gap-2 @2xl/main:grid-cols-[minmax(0,1fr)_150px_auto]">
        <Field label={t("field.email")} htmlFor={`${formId}-email`}>
          <Input
            id={`${formId}-email`}
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setDuplicate(null);
            }}
            placeholder="name@example.com"
            autoComplete="off"
            required
          />
        </Field>
        <Field label={m("role")}>
          <Select label={m("role")} value={role} options={roleOptions(myRole)} onChange={setRole} />
        </Field>
        <Button type="submit" size="md" variant="primary" icon={Mail01Icon} disabled={!email.trim()} loading={invite.isPending}>
          {m("send")}
        </Button>
      </form>
      <div role="radiogroup" aria-label={m("role")} className="grid gap-2 @2xl/main:grid-cols-3">
        {ROLES.map((candidate) => {
          const selected = candidate === role;
          const allowed = candidate !== "owner" || myRole === "owner";
          return (
            <button
              key={candidate}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!allowed}
              onClick={() => setRole(candidate)}
              className={cx(
                "rounded-lg px-3 py-2.5 text-left outline-none transition-[background,box-shadow,scale] active:scale-[0.99] focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50",
                selected ? "bg-brand-tint shadow-[inset_0_0_0_1px_var(--color-brand-line)]" : "bg-sunk shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-well/60",
              )}
            >
              <b className={cx("flex items-center gap-1.5 text-12.5 font-medium", selected ? "text-brand-ink" : "text-ink-2")}>
                {selected ? <Icon icon={CheckmarkCircle02Icon} size={14} className="text-brand" /> : null}
                {ROLE_LABELS[candidate]}
              </b>
              <p className="mt-[3px] text-12 leading-[18px] text-mute-2">{allowed ? ROLE_DESCRIPTIONS[candidate] : m("ownersOnlyInvite")}</p>
            </button>
          );
        })}
      </div>
      <FormError error={duplicate ? new Error(duplicate) : invite.error} />
      <UpgradeDialog open={paywall} onOpenChange={setPaywall} />
    </SettingsCard>
  );
}

function ListHead({ children }: { readonly children: ReactNode }) {
  return <div className={cx(ROW, "h-[34px] text-12 text-mute-2")}>{children}</div>;
}

export function MembersCard() {
  const { data: members } = useActionSuspenseQuery("listMembers", {});
  const { data: profile } = useActionSuspenseQuery("getProfile", {});
  const { role: myRole } = useCurrentOrg();
  const change = useActionMutation("changeMemberRole");
  const remove = useActionMutation("removeMember");
  const [removing, setRemoving] = useState<MemberSummary | null>(null);
  const owners = members.filter((member) => member.role === "owner").length;
  const admin = canAdmin(myRole);

  const lockOf = (member: MemberSummary): string | null => {
    if (!admin) return null;
    if (member.role === "owner" && myRole !== "owner") return m("ownersOnlyChange");
    if (member.role === "owner" && owners === 1) return m("lastOwner");
    return null;
  };
  const canRemove = (member: MemberSummary) => admin && member.userId !== profile.id && !(member.role === "owner" && (myRole !== "owner" || owners === 1));

  return (
    <SettingsCard title={m("membersCount", { n: members.length })} description={m("lastOwnerNote")}>
      <div className="-mx-5 -mt-1 -mb-5">
        {change.error ? (
          <div className="px-5 pb-3">
            <Notice tone="error">{errorMessage(change.error)}</Notice>
          </div>
        ) : null}
        <ListHead>
          <span>{m("member")}</span>
          <span>{m("role")}</span>
          <span className="hidden @2xl/main:block">{m("joined")}</span>
          <span />
        </ListHead>
        <ul className="border-t border-line-2">
          {members.map((member) => {
            const me = member.userId === profile.id;
            const lock = lockOf(member);
            return (
              <li key={member.userId} className={cx(ROW, "min-h-[60px] border-b border-line-2 py-2 last:border-b-0")}>
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar kind="person" name={member.name} seed={member.userId} image={member.image} size={32} />
                  <div className="min-w-0">
                    <b className="block truncate text-13.5 font-medium text-ink">
                      {member.name}
                      {me ? <span className="font-normal text-mute-2">{m("you")}</span> : null}
                    </b>
                    <small className="mt-px block truncate text-12 text-mute-2">{member.email}</small>
                  </div>
                </div>
                <div className="justify-self-start">
                  {!admin ? (
                    <span className="text-13 text-mute">{ROLE_LABELS[member.role]}</span>
                  ) : lock ? (
                    <Tooltip content={lock}>
                      <span tabIndex={0} className="inline-flex h-[30px] items-center gap-1.5 text-13 text-mute outline-none">
                        <Icon icon={SquareLock02Icon} size={13} className="text-faint" />
                        {ROLE_LABELS[member.role]}
                      </span>
                    </Tooltip>
                  ) : (
                    <Select
                      look="chip"
                      label={m("roleOf", { name: member.name })}
                      value={member.role}
                      options={roleOptions(myRole)}
                      disabled={change.isPending}
                      onChange={(role) => {
                        if (role !== member.role) change.mutate({ userId: member.userId, role });
                      }}
                      className="h-[30px] pr-2 pl-2.5 text-13 font-normal"
                    />
                  )}
                </div>
                <span className="hidden text-12.5 text-mute-2 @2xl/main:block">{m("joinedOn", { date: formatDate(member.joinedAt) })}</span>
                {me ? (
                  <span />
                ) : (
                  <Menu
                    align="end"
                    width={196}
                    label={m("moreFor", { name: member.name })}
                    triggerClassName="grid size-[30px] place-items-center rounded-md text-faint outline-none transition-colors hover:bg-well hover:text-ink-2 focus-visible:shadow-focus data-[popup-open]:bg-well data-[popup-open]:text-ink-2"
                    trigger={<Icon icon={MoreHorizontalIcon} size={16} />}
                  >
                    <MenuItem icon={Mail01Icon} onSelect={() => void navigator.clipboard.writeText(member.email)}>
                      {m("copyEmail")}
                    </MenuItem>
                    {canRemove(member) ? (
                      <>
                        <MenuSeparator />
                        <MenuItem icon={Cancel01Icon} tone="danger" onSelect={() => setRemoving(member)}>
                          {m("remove")}
                        </MenuItem>
                      </>
                    ) : null}
                  </Menu>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(null);
            remove.reset();
          }
        }}
        title={m("removeTitle", { name: removing?.name ?? "" })}
        description={m("removeBody", { email: removing?.email ?? "" })}
        confirmLabel={m("remove")}
        busy={remove.isPending}
        error={remove.error}
        onConfirm={() => {
          if (removing) remove.mutate({ userId: removing.userId }, { onSuccess: () => setRemoving(null) });
        }}
      />
    </SettingsCard>
  );
}

export function PendingInvitationsCard() {
  const invitations = useActionQuery("listInvitations", {});
  const revoke = useActionMutation("revokeInvitation");
  if (!invitations.data || invitations.data.length === 0) return null;
  return (
    <SettingsCard title={m("pendingCount", { n: invitations.data.length })}>
      <div className="-mx-5 -mt-1 -mb-5">
        {revoke.error ? (
          <div className="px-5 pb-3">
            <Notice tone="error">{errorMessage(revoke.error)}</Notice>
          </div>
        ) : null}
        <ListHead>
          <span>Email</span>
          <span>{m("role")}</span>
          <span className="hidden @2xl/main:block">{m("expires")}</span>
          <span />
        </ListHead>
        <ul className="border-t border-line-2">
          {invitations.data.map((invitation) => (
            <li key={invitation.id} className={cx(ROW, "min-h-[60px] border-b border-line-2 py-2 last:border-b-0")}>
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-faint shadow-[inset_0_0_0_1px_var(--color-line-4)]">
                  <Icon icon={Mail01Icon} size={15} />
                </span>
                <div className="min-w-0">
                  <b className="block truncate text-13.5 font-medium text-ink">{invitation.email}</b>
                  <small className="mt-px block truncate text-12 text-mute-2">
                    {m("waiting", { by: invitation.invitedByName ? m("invitedBy", { name: invitation.invitedByName }) : m("invitedByKey") })}
                    <span className="@2xl/main:hidden"> · {m("expiresOn", { date: monthDay(invitation.expiresAt) })}</span>
                  </small>
                </div>
              </div>
              <span className="text-13 text-mute">{ROLE_LABELS[invitation.role]}</span>
              <span className="hidden text-12.5 text-mute-2 @2xl/main:block">{m("expiresOn", { date: monthDay(invitation.expiresAt) })}</span>
              <Button size="xs" variant="ghost" className="justify-self-end px-1.5" loading={revoke.isPending && revoke.variables?.invitationId === invitation.id} onClick={() => revoke.mutate({ invitationId: invitation.id })}>
                {m("revoke")}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </SettingsCard>
  );
}
