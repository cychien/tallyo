import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";

import type { Profile } from "../../../actions/account.js";
import { Avatar, AvatarUploader } from "../../components/ui/avatar.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { FooterEnd, SettingsCard } from "../../components/ui/card.js";
import { CheckboxField } from "../../components/ui/choice.js";
import { ConfirmDialog } from "../../components/ui/confirm-dialog.js";
import { Field, Input, PasswordInput } from "../../components/ui/field.js";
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
      title="基本資料"
      footer={
        <>
          <SaveStatus error={update.error ?? image.error} saved={update.isSuccess && !dirty} hint="其他成員會看到這個名稱" />
          <FooterEnd>
            <Button type="submit" form={nameId} variant="primary" disabled={!dirty || !name.trim()} loading={update.isPending}>
              儲存
            </Button>
          </FooterEnd>
        </>
      }
    >
      <AvatarUploader
        kind="person"
        name={profile.name}
        image={profile.image}
        hint="PNG 或 JPG，建議 256 × 256 以上。"
        busy={image.isPending}
        onChange={(next) => image.mutate({ image: next })}
      />
      <form id={nameId} onSubmit={save}>
        <Field label="名稱" htmlFor={`${nameId}-name`} className="max-w-[420px]">
          <Input id={`${nameId}-name`} value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} autoComplete="name" />
        </Field>
      </form>
    </SettingsCard>
  );
}

export function EmailCard() {
  const { data: profile } = useActionSuspenseQuery("getProfile", {});
  return (
    <SettingsCard title="Email">
      <div className="min-w-0 text-13.5">
        <b className="block truncate font-medium text-ink">{profile.email}</b>
        <small className="mt-0.5 block text-11.5 text-mute-2">{formatDate(profile.createdAt)} 註冊</small>
      </div>
    </SettingsCard>
  );
}

const EMPTY_PASSWORDS = { current: "", next: "", again: "" };

const PASSWORD_ERRORS: Readonly<Record<string, string>> = {
  "The current password is incorrect.": "目前密碼不正確",
  "This account signs in with Google and has no password to change.": "這個帳號用 Google 登入，沒有密碼可以變更",
  "This account already has a password; change it with the current one.": "這個帳號已經有密碼了，請用目前的密碼變更",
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
      title="密碼"
      description="你目前用 Google 登入。設定密碼後，也能用 Email 和密碼登入。"
      footer={
        <>
          <SaveStatus error={passwordError(set.error)} />
          <FooterEnd>
            <Button type="submit" form={formId} disabled={!ready} loading={set.isPending}>
              設定密碼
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
      <Field label="新密碼" htmlFor={`${formId}-next`} error={weak ?? undefined}>
        <PasswordInput id={`${formId}-next`} value={fields.next} onChange={(event) => edit({ next: event.target.value })} placeholder="設定新密碼" autoComplete="new-password" aria-invalid={weak !== null} />
        {weak ? null : <PasswordRules password={fields.next} />}
      </Field>
      <Field label="再輸入一次新密碼" htmlFor={`${formId}-again`} error={mismatch ? "兩次輸入的密碼不一樣" : undefined}>
        <PasswordInput id={`${formId}-again`} value={fields.again} onChange={(event) => edit({ again: event.target.value })} placeholder="確認新密碼" autoComplete="new-password" aria-invalid={mismatch} />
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
      title="密碼"
      footer={
        <>
          {change.isSuccess ? (
            <span role="status" className="font-medium text-up">
              密碼已變更{change.data.otherSessionsRevoked ? "，其他裝置已登出" : ""}
            </span>
          ) : (
            <SaveStatus error={passwordError(change.error)} />
          )}
          <FooterEnd>
            <Button type="submit" form={formId} disabled={!ready} loading={change.isPending}>
              變更密碼
            </Button>
          </FooterEnd>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="grid gap-[18px]">
        <input type="text" name="username" autoComplete="username" hidden readOnly />
        <Field label="目前密碼" htmlFor={`${formId}-current`} className="max-w-[420px]">
          <PasswordInput id={`${formId}-current`} value={fields.current} onChange={(event) => edit({ current: event.target.value })} placeholder="輸入目前的密碼" autoComplete="current-password" />
        </Field>
        <div className="grid gap-4 @2xl/main:grid-cols-2">
          <NewPasswordFields fields={fields} edit={edit} formId={formId} weak={showWeak ? weak : null} mismatch={mismatch} />
        </div>
        <CheckboxField checked={signOutOthers} onChange={setSignOutOthers}>
          同時登出其他裝置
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
    <SettingsCard title={`你加入的組織 · ${orgs.length}`} description="離開後就看不到該組織的報表，要回來得請成員重新邀請。">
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
                        目前所在
                      </Badge>
                    ) : null}
                  </b>
                  {isCurrent ? (
                    <small className="mt-px block text-11.5 text-mute-2">
                      {sites.length} 個網站 · {members.length} 位成員
                    </small>
                  ) : null}
                </div>
              </div>
              <span className="w-20 text-mute">{ROLE_LABELS[org.role]}</span>
              <span className="flex w-[200px] justify-end">
                {isCurrent && soleOwner ? (
                  <span className="text-right text-11.5 text-faint">你是唯一的擁有者，無法離開</span>
                ) : (
                  <Button size="xs" variant="quiet-danger" onClick={() => setLeaving(org)}>
                    離開組織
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
        title={`離開${leaving?.name ?? ""}？`}
        description="離開後就看不到這個組織的報表，要回來得請成員重新邀請。"
        confirmLabel="離開組織"
        busy={leave.isPending}
        error={leave.error}
        onConfirm={() => {
          if (leaving) confirmLeave(leaving);
        }}
      />
    </SettingsCard>
  );
}
