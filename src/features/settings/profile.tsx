import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";

import type { Profile } from "../../../actions/account.js";
import { LOCALES, type Locale } from "../../../i18n/index.js";
import { Avatar, AvatarUploader } from "../../components/ui/avatar.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../components/ui/card.js";
import { CheckboxField } from "../../components/ui/choice.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { Field, Input, PasswordInput } from "../../components/ui/field.js";
import { locale, messages, t } from "../../i18n/index.js";
import { LOCALE_NAMES, switchLocale } from "../../i18n/switch.js";
import { formatDate } from "../../lib/format.js";
import { newPasswordError, PASSWORD_MESSAGES } from "../auth/flow.js";
import { PasswordRules } from "../auth/password-rules.js";
import { passwordChecks } from "../../../password.js";
import { ROLE_LABELS } from "../../lib/roles.js";
import { activeOrg, setActiveOrg } from "../../org.js";
import { lastSite } from "../../shell/preferences.js";
import { type CurrentOrg, useCurrentOrg } from "../../lib/active-org.js";
import { useDraft } from "./draft.js";
import { SaveStatus } from "./save-status.js";
import { Select } from "../../components/ui/select.js";

const m = messages({
  "zh-TW": {
    basics: "基本資料",
    nameHint: "其他成員會看到這個名稱",
    save: "儲存",
    avatarHint: "PNG 或 JPG，建議 256 × 256 以上。",
    name: "名稱",
    signedUp: "{date} 註冊",
    wrongCurrent: "目前密碼不正確",
    googleOnly: "這個帳號用 Google 登入，沒有密碼可以變更",
    hasPassword: "這個帳號已經有密碼了，請用目前的密碼變更",
    password: "密碼",
    googleBody: "你目前用 Google 登入。設定密碼後，也能用 Email 和密碼登入。",
    setPassword: "設定密碼",
    newPassword: "新密碼",
    newPlaceholder: "設定新密碼",
    again: "再輸入一次新密碼",
    mismatch: "兩次輸入的密碼不一樣",
    confirmPlaceholder: "確認新密碼",
    changed: "密碼已變更",
    changedOthers: "密碼已變更，其他裝置已登出",
    change: "變更密碼",
    current: "目前密碼",
    currentPlaceholder: "輸入目前的密碼",
    signOutOthers: "同時登出其他裝置",
    orgs: "你加入的組織 · {n}",
    orgsBody: "離開後就看不到該組織的報表，要回來得請成員重新邀請。",
    currentOrg: "目前所在",
    orgSites: "{n} 個網站",
    orgMembers: "{n} 位成員",
    soleOwner: "你是唯一的擁有者，無法離開",
    leave: "離開組織",
    leaveTitle: "離開{org}？",
    leaveBody: "離開後就看不到這個組織的報表，要回來得請成員重新邀請。",
  },
  "zh-CN": {
    basics: "基本信息",
    nameHint: "其他成员会看到这个名称",
    save: "保存",
    avatarHint: "PNG 或 JPG，建议 256 × 256 以上。",
    name: "名称",
    signedUp: "{date} 注册",
    wrongCurrent: "当前密码不正确",
    googleOnly: "该账号使用 Google 登录，没有可修改的密码",
    hasPassword: "该账号已设置密码，请通过当前密码修改",
    password: "密码",
    googleBody: "你当前使用 Google 登录。设置密码后，也可以用邮箱和密码登录。",
    setPassword: "设置密码",
    newPassword: "新密码",
    newPlaceholder: "设置新密码",
    again: "再输入一次新密码",
    mismatch: "两次输入的密码不一致",
    confirmPlaceholder: "确认新密码",
    changed: "密码已修改",
    changedOthers: "密码已修改，其他设备已退出登录",
    change: "修改密码",
    current: "当前密码",
    currentPlaceholder: "输入当前密码",
    signOutOthers: "同时在其他设备上退出登录",
    orgs: "你加入的组织 · {n}",
    orgsBody: "离开后将无法查看该组织的报表，如需重新加入，需由成员再次邀请。",
    currentOrg: "当前",
    orgSites: "{n} 个网站",
    orgMembers: "{n} 位成员",
    soleOwner: "你是唯一的所有者，无法离开",
    leave: "离开组织",
    leaveTitle: "离开{org}？",
    leaveBody: "离开后将无法查看该组织的报表，如需重新加入，需由成员再次邀请。",
  },
  en: {
    basics: "Basic info",
    nameHint: "Other members see this name",
    save: "Save",
    avatarHint: "PNG or JPG, at least 256 × 256 recommended.",
    name: "Name",
    signedUp: "Joined {date}",
    wrongCurrent: "The current password is incorrect",
    googleOnly: "This account signs in with Google and has no password to change",
    hasPassword: "This account already has a password. Change it with the current one",
    password: "Password",
    googleBody: "You sign in with Google. Set a password to also sign in with email and password.",
    setPassword: "Set password",
    newPassword: "New password",
    newPlaceholder: "Set a new password",
    again: "Enter the new password again",
    mismatch: "The passwords don't match",
    confirmPlaceholder: "Confirm new password",
    changed: "Password changed",
    changedOthers: "Password changed; other devices were signed out",
    change: "Change password",
    current: "Current password",
    currentPlaceholder: "Enter your current password",
    signOutOthers: "Also sign out other devices",
    orgs: "Your organizations · {n}",
    orgsBody: "Once you leave, you can't see that organization's reports; a member has to invite you again to come back.",
    currentOrg: "Current",
    orgSites: { one: "{n} site", other: "{n} sites" },
    orgMembers: { one: "{n} member", other: "{n} members" },
    soleOwner: "You're the only owner, so you can't leave",
    leave: "Leave organization",
    leaveTitle: "Leave {org}?",
    leaveBody: "Once you leave, you can't see this organization's reports; a member has to invite you again to come back.",
  },
});

export function BasicsCard() {
  const { data: profile } = useActionSuspenseQuery("getProfile", {});
  const [name, setName, dirty] = useDraft(profile.name);
  const update = useActionMutation("updateProfile");
  const image = useActionMutation("updateProfile");
  const nameId = useId();
  const save = (event: FormEvent) => {
    event.preventDefault();
    update.mutate({ name: name.trim() });
  };
  return (
    <SettingsCard
      title={m("basics")}
      footer={
        <>
          <SaveStatus error={update.error ?? image.error} saved={update.isSuccess && !dirty} hint={m("nameHint")} />
          <FooterEnd>
            <Button type="submit" form={nameId} variant="primary" disabled={!dirty || !name.trim()} loading={update.isPending}>
              {m("save")}
            </Button>
          </FooterEnd>
        </>
      }
    >
      <AvatarUploader
        kind="person"
        name={profile.name}
        image={profile.image}
        hint={m("avatarHint")}
        onChange={(next) => image.mutateAsync({ image: next })}
      />
      <form id={nameId} onSubmit={save}>
        <Field label={m("name")} htmlFor={`${nameId}-name`} className="max-w-[420px]">
          <Input id={`${nameId}-name`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} autoComplete="name" />
        </Field>
      </form>
    </SettingsCard>
  );
}

export function EmailCard() {
  const { data: profile } = useActionSuspenseQuery("getProfile", {});
  return (
    <SettingsCard title={t("field.email")}>
      <div className="min-w-0 text-13.5">
        <b className="block truncate font-medium text-ink">{profile.email}</b>
        <small className="mt-0.5 block text-12 text-mute-2">{m("signedUp", { date: formatDate(profile.createdAt) })}</small>
      </div>
    </SettingsCard>
  );
}

const EMPTY_PASSWORDS = { current: "", next: "", again: "" };

const PASSWORD_ERRORS: Readonly<Record<string, string>> = {
  "The current password is incorrect.": m("wrongCurrent"),
  "This account signs in with Google and has no password to change.": m("googleOnly"),
  "This account already has a password; change it with the current one.": m("hasPassword"),
  "The new password is too short.": PASSWORD_MESSAGES.too_short,
  "The new password is too long.": PASSWORD_MESSAGES.too_long,
  "The new password needs letters and a number or symbol.": PASSWORD_MESSAGES.needs_mix,
  "The new password must not contain your name or email.": PASSWORD_MESSAGES.contains_identity,
  "The new password is too common or easy to guess.": PASSWORD_MESSAGES.too_common,
};

function passwordError(error: Error | null): Error | null {
  const known = error ? PASSWORD_ERRORS[error.message] : undefined;
  return known ? new Error(known) : error;
}

export function PasswordCard() {
  const { data: profile, refetch } = useActionSuspenseQuery("getProfile", {});
  return profile.hasPassword ? <ChangePasswordCard profile={profile} /> : <SetPasswordCard profile={profile} onSet={() => void refetch()} />;
}

/** An account that signs in only with Google adds a password, so it can also sign in with its email. */
function SetPasswordCard({ profile, onSet }: { readonly profile: Profile; readonly onSet: () => void }) {
  const [fields, setFields] = useState(EMPTY_PASSWORDS);
  const set = useActionMutation("setPassword");
  const formId = useId();
  const weak = fields.next.length > 0 ? newPasswordError(fields.next, { email: profile.email, name: profile.name }) : null;
  const showWeak = weak !== null && passwordChecks(fields.next).length;
  const mismatch = fields.again.length > 0 && fields.again !== fields.next;
  const ready = fields.next.length > 0 && !weak && fields.again === fields.next;
  const edit = (patch: Partial<typeof EMPTY_PASSWORDS>) => setFields({ ...fields, ...patch });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) set.mutate({ newPassword: fields.next }, { onSuccess: onSet });
  };
  return (
    <SettingsCard
      title={m("password")}
      description={m("googleBody")}
      footer={
        <>
          <SaveStatus error={passwordError(set.error)} />
          <FooterEnd>
            <Button type="submit" form={formId} disabled={!ready} loading={set.isPending}>
              {m("setPassword")}
            </Button>
          </FooterEnd>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="grid gap-4 @2xl/main:grid-cols-2">
        <input type="text" name="username" autoComplete="username" value={profile.email} hidden readOnly />
        <NewPasswordFields fields={fields} edit={edit} formId={formId} weak={showWeak ? weak : null} mismatch={mismatch} />
      </form>
    </SettingsCard>
  );
}

function NewPasswordFields({
  fields,
  edit,
  formId,
  weak,
  mismatch,
}: {
  readonly fields: typeof EMPTY_PASSWORDS;
  readonly edit: (patch: Partial<typeof EMPTY_PASSWORDS>) => void;
  readonly formId: string;
  readonly weak: string | null;
  readonly mismatch: boolean;
}) {
  return (
    <>
      <Field label={m("newPassword")} htmlFor={`${formId}-next`} error={weak ?? undefined}>
        <PasswordInput id={`${formId}-next`} value={fields.next} onChange={(event) => edit({ next: event.target.value })} placeholder={m("newPlaceholder")} autoComplete="new-password" aria-invalid={weak !== null} />
        {weak ? null : <PasswordRules password={fields.next} />}
      </Field>
      <Field label={m("again")} htmlFor={`${formId}-again`} error={mismatch ? m("mismatch") : undefined}>
        <PasswordInput id={`${formId}-again`} value={fields.again} onChange={(event) => edit({ again: event.target.value })} placeholder={m("confirmPlaceholder")} autoComplete="new-password" aria-invalid={mismatch} />
      </Field>
    </>
  );
}

function ChangePasswordCard({ profile }: { readonly profile: Profile }) {
  const [fields, setFields] = useState(EMPTY_PASSWORDS);
  const [signOutOthers, setSignOutOthers] = useState(true);
  const change = useActionMutation("changePassword");
  const formId = useId();
  const weak = fields.next.length > 0 ? newPasswordError(fields.next, { email: profile.email, name: profile.name }) : null;
  const showWeak = weak !== null && passwordChecks(fields.next).length;
  const mismatch = fields.again.length > 0 && fields.again !== fields.next;
  const ready = fields.current.length > 0 && fields.next.length > 0 && !weak && fields.again === fields.next;
  const edit = (patch: Partial<typeof EMPTY_PASSWORDS>) => {
    if (change.isSuccess) change.reset();
    setFields({ ...fields, ...patch });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    change.mutate(
      { currentPassword: fields.current, newPassword: fields.next, revokeOtherSessions: signOutOthers },
      { onSuccess: () => setFields(EMPTY_PASSWORDS) },
    );
  };
  return (
    <SettingsCard
      title={m("password")}
      footer={
        <>
          {change.isSuccess ? (
            <span role="status" className="font-medium text-up">
              {change.data.otherSessionsRevoked ? m("changedOthers") : m("changed")}
            </span>
          ) : (
            <SaveStatus error={passwordError(change.error)} />
          )}
          <FooterEnd>
            <Button type="submit" form={formId} disabled={!ready} loading={change.isPending}>
              {m("change")}
            </Button>
          </FooterEnd>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="grid gap-[18px]">
        <input type="text" name="username" autoComplete="username" hidden readOnly />
        <Field label={m("current")} htmlFor={`${formId}-current`} className="max-w-[420px]">
          <PasswordInput id={`${formId}-current`} value={fields.current} onChange={(event) => edit({ current: event.target.value })} placeholder={m("currentPlaceholder")} autoComplete="current-password" />
        </Field>
        <div className="grid gap-4 @2xl/main:grid-cols-2">
          <NewPasswordFields fields={fields} edit={edit} formId={formId} weak={showWeak ? weak : null} mismatch={mismatch} />
        </div>
        <CheckboxField checked={signOutOthers} onChange={setSignOutOthers}>
          {m("signOutOthers")}
        </CheckboxField>
      </form>
    </SettingsCard>
  );
}

export function MyOrgsCard() {
  const { data: orgs } = useActionSuspenseQuery("listMyOrgs", {});
  const { data: members } = useActionSuspenseQuery("listMembers", {});
  const { data: sites } = useActionSuspenseQuery("listSites", {});
  const current = useCurrentOrg();
  const [leaving, setLeaving] = useState<CurrentOrg | null>(null);
  const leave = useActionMutation("leaveOrg");
  const queryClient = useQueryClient();
  const soleOwner = current.role === "owner" && members.filter((member) => member.role === "owner").length === 1;

  const confirmLeave = (org: CurrentOrg) => {
    const home = activeOrg() ?? current.id;
    const elsewhere = org.id !== current.id;
    // leaveOrg acts in the org the request names, so the header points at the one being left for this call only.
    if (elsewhere) setActiveOrg(org.id);
    leave.mutate(
      {},
      {
        onSettled: () => {
          if (elsewhere) setActiveOrg(home);
        },
        onSuccess: () => {
          if (!elsewhere) {
            setActiveOrg(null);
            lastSite.set(null);
          }
          window.location.assign(elsewhere ? "/settings/profile" : "/");
        },
        onError: () => {
          if (elsewhere) void queryClient.invalidateQueries();
        },
      },
    );
  };

  return (
    <SettingsCard title={m("orgs", { n: orgs.length })} description={m("orgsBody")}>
      <ul className="-mx-5 -mt-1 -mb-5 border-t border-line-2">
        {orgs.map((org) => {
          const isCurrent = org.id === current.id;
          return (
            <li key={org.id} className="flex min-h-[60px] flex-wrap items-center gap-x-3.5 gap-y-1 border-b border-line-2 py-2.5 pr-3.5 pl-5 text-13 last:border-b-0">
              <div className="flex min-w-0 flex-1 basis-56 items-center gap-3">
                <Avatar kind="org" name={org.name} image={org.avatar} size={32} className="!rounded-[9px] !text-14" />
                <div className="min-w-0">
                  <b className="flex min-w-0 items-center gap-2 text-13.5 font-medium text-ink">
                    <span className="truncate">{org.name}</span>
                    {isCurrent ? (
                      <Badge tone="green" size="sm">
                        {m("currentOrg")}
                      </Badge>
                    ) : null}
                  </b>
                  {isCurrent ? (
                    <small className="mt-px block text-12 text-mute-2">
                      {m("orgSites", { n: sites.length })} · {m("orgMembers", { n: members.length })}
                    </small>
                  ) : null}
                </div>
              </div>
              <span className="w-20 text-mute">{ROLE_LABELS[org.role]}</span>
              <span className="flex w-[200px] justify-end">
                {isCurrent && soleOwner ? (
                  <span className="text-right text-12 text-faint">{m("soleOwner")}</span>
                ) : (
                  <Button size="xs" variant="quiet-danger" onClick={() => setLeaving(org)}>
                    {m("leave")}
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={leaving !== null}
        onOpenChange={(open) => {
          if (!open) {
            setLeaving(null);
            leave.reset();
          }
        }}
        title={m("leaveTitle", { org: leaving?.name ?? "" })}
        description={m("leaveBody")}
        confirmLabel={m("leave")}
        busy={leave.isPending}
        error={leave.error}
        onConfirm={() => {
          if (leaving) confirmLeave(leaving);
        }}
      />
    </SettingsCard>
  );
}

const language = messages({
  "zh-TW": { title: "語言", description: "Tallyo 的介面，以及寄給你的 Email 與推播通知所用的語言。", label: "語言" },
  "zh-CN": { title: "语言", description: "Tallyo 界面以及发给你的邮件和推送通知所使用的语言。", label: "语言" },
  en: { title: "Language", description: "The language of Tallyo's interface, and of the emails and push notifications you receive.", label: "Language" },
});

export function LanguageCard() {
  return (
    <SettingsCard title={language("title")} description={language("description")}>
      <div className="max-w-[420px]">
        <Select<Locale> label={language("label")} value={locale} onChange={switchLocale} options={LOCALES.map((value) => ({ value, label: LOCALE_NAMES[value] }))} />
      </div>
    </SettingsCard>
  );
}
