import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { ensureActionQueryData, useActionMutation, useActionSuspenseQuery, useSession } from "@parlor/client/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";

import { auth } from "../auth/client.js";
import { SplitLayout } from "../components/split-layout.js";
import { Button, ButtonLink } from "../components/ui/button.js";
import { Field, Input, PasswordInput } from "../components/ui/field.js";
import { Notice } from "../components/ui/feedback.js";
import { useEnterApp } from "../features/auth/enter-app.js";
import { failureMessage, newPasswordError } from "../features/auth/flow.js";
import { PasswordRules } from "../features/auth/password-rules.js";
import { TermsConsent } from "../components/legal.js";
import {
  ExpiredMark,
  InviteArt,
  InviteHeader,
  InviteLead,
  InviteNote,
  type InvitationView,
  LockedEmail,
  RoleSummary,
  SignedInAs,
} from "../features/onboarding/invite.js";
import { SignOutLink } from "../features/onboarding/steps.js";
import { intlLocale, messages } from "../i18n/index.js";
import { errorMessage } from "../lib/format.js";
import { activeOrg, refusesStoredOrg, setActiveOrg } from "../org.js";

const m = messages({
  "zh-TW": {
    accept: "接受邀請，前往總覽",
    expires: "邀請 {date} 到期。不想加入的話，忽略這封信就好。",
    sentTo: "這份邀請是寄給 {email}，請用這個 Email 登入後再接受。",
    switchTo: "改用 {email} 登入",
    inviter: "邀請你的人",
    resendHere: "想用現在這個帳號加入？請{inviter}改寄到這個 Email。",
    lead: "設定密碼完成註冊，就會直接加入，不用再建立組織。",
    email: "Email",
    name: "名字",
    namePlaceholder: "你的名字",
    password: "設定密碼",
    join: "註冊並加入{org}",
    consentAction: "註冊",
    haveAccount: "已經有帳號？",
    signIn: "登入",
    expired: "這個邀請已經失效",
    expiredBody: "邀請連結 7 天後會過期，被撤回或用過一次也會失效。請{inviter}從 Tallyo 再寄一次。",
    back: "回到 Tallyo",
    signInTallyo: "登入 Tallyo",
    thatOrg: "那個組織",
    alreadyMember: "已經是成員了？從左上角的組織選單切換到{org}。",
  },
  "zh-CN": {
    accept: "接受邀请，前往概览",
    expires: "邀请将于 {date} 到期。如果不想加入，忽略这封邮件即可。",
    sentTo: "这份邀请是发给 {email} 的，请用这个邮箱登录后再接受。",
    switchTo: "改用 {email} 登录",
    inviter: "邀请你的人",
    resendHere: "想用当前账号加入？请{inviter}改发到这个邮箱。",
    lead: "设置密码完成注册后即可直接加入，无需再创建组织。",
    email: "邮箱",
    name: "名字",
    namePlaceholder: "你的名字",
    password: "设置密码",
    join: "注册并加入{org}",
    consentAction: "注册",
    haveAccount: "已经有账号？",
    signIn: "登录",
    expired: "这个邀请已失效",
    expiredBody: "邀请链接 7 天后过期，被撤回或使用过一次后也会失效。请{inviter}从 Tallyo 重新发送。",
    back: "返回 Tallyo",
    signInTallyo: "登录 Tallyo",
    thatOrg: "那个组织",
    alreadyMember: "已经是成员了？从左上角的组织菜单切换到{org}。",
  },
  en: {
    accept: "Accept and go to the overview",
    expires: "The invitation expires on {date}. If you'd rather not join, just ignore the email.",
    sentTo: "This invitation was sent to {email}. Sign in with that email to accept it.",
    switchTo: "Sign in as {email}",
    inviter: "the person who invited you",
    resendHere: "Want to join with this account? Ask {inviter} to send it to this email instead.",
    lead: "Set a password to finish signing up, and you'll join right away. No need to create an organization.",
    email: "Email",
    name: "Name",
    namePlaceholder: "Your name",
    password: "Set a password",
    join: "Sign up and join {org}",
    consentAction: "signing up",
    haveAccount: "Already have an account? ",
    signIn: "Sign in",
    expired: "This invitation is no longer valid",
    expiredBody: "Invitation links expire after 7 days, and stop working once revoked or used. Ask {inviter} to send another from Tallyo.",
    back: "Back to Tallyo",
    signInTallyo: "Sign in to Tallyo",
    thatOrg: "that organization",
    alreadyMember: "Already a member? Switch to {org} from the organization menu at the top left.",
  },
});

export const Route = createFileRoute("/invite/$token")({
  staticData: {
    description:
      "An invitation link, signed in or not: the organization, who invited you, your role and the sites you will see. " +
      "Signed in with the invited email: accept and open the organization. Another account: sign in with the invited email. " +
      "Signed out: create an account with the invited email and join, or sign in. Expired, used or revoked links say so.",
  },
  loader: async ({ context, params }) => {
    const preview = () => ensureActionQueryData(context, "getInvitation", { token: params.token });
    try {
      return await preview();
    } catch (error) {
      // The org this browser remembers can belong to the account used before; this page needs none.
      if (!refusesStoredOrg(error, activeOrg())) throw error;
      setActiveOrg(null);
      return preview();
    }
  },
  component: Invite,
});

function expiryOf(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(intlLocale, { month: "short", day: "numeric" });
}

function Invite() {
  const { token } = Route.useParams();
  const session = useSession();
  const { data: invitation, refetch } = useActionSuspenseQuery("getInvitation", { token });
  const signedIn = session.status === "signed-in" ? session.user.email : null;
  // Signing up signs in before the join finishes; the form stays until it does.
  const [signingUp, setSigningUp] = useState(false);

  // The preview says who is signed in; ask again when that changes on this page (sign-up, sign-out).
  useEffect(() => {
    if (session.status === "loading") return;
    if ((signedIn ?? "").toLowerCase() !== (invitation.signedInEmail ?? "").toLowerCase()) void refetch();
  }, [session.status, signedIn, invitation.signedInEmail, refetch]);

  if (session.status === "loading") return null;

  return (
    <SplitLayout art={<InviteArt invitation={invitation} />} footer={signedIn ? <SignOutLink /> : null} formClassName="max-w-[380px]">
      {invitation.status !== "valid" || !invitation.org || !invitation.email || !invitation.role ? (
        <Unavailable invitation={invitation} signedIn={signedIn} />
      ) : !signedIn || signingUp ? (
        <JoinWithNewAccount invitation={invitation} email={invitation.email} token={token} onSigningUp={setSigningUp} />
      ) : signedIn.toLowerCase() !== invitation.email.toLowerCase() ? (
        <WrongAccount invitation={invitation} email={invitation.email} signedIn={signedIn} token={token} />
      ) : (
        <Accept invitation={invitation} role={invitation.role} signedIn={signedIn} token={token} />
      )}
    </SplitLayout>
  );
}

/** Accepting switches to the new org and drops everything cached for the old one. */
function useJoin(token: string) {
  const accept = useActionMutation("acceptInvitation");
  const queryClient = useQueryClient();
  const enterApp = useEnterApp();
  const session = useSession();
  const [joinedOrg, setJoinedOrg] = useState<string | null>(null);
  // Right after sign-up the session store is not signed in yet; going home before it is would bounce through sign-in.
  useEffect(() => {
    if (joinedOrg === null || session.status !== "signed-in") return;
    setActiveOrg(joinedOrg);
    queryClient.clear();
    void enterApp("/");
  }, [joinedOrg, session.status, queryClient, enterApp]);
  const joined = (orgId: string) => setJoinedOrg(orgId);
  // Joining needs no org, and the one this browser remembers may be another account's.
  return {
    accept,
    join: () => {
      setActiveOrg(null);
      accept.mutate({ token }, { onSuccess: ({ orgId }) => joined(orgId) });
    },
    joinAfterSignUp: async () => {
      setActiveOrg(null);
      joined((await accept.mutateAsync({ token })).orgId);
    },
  };
}

function Accept({ invitation, role, signedIn, token }: { readonly invitation: InvitationView; readonly role: NonNullable<InvitationView["role"]>; readonly signedIn: string; readonly token: string }) {
  const { accept, join } = useJoin(token);
  return (
    <>
      <InviteHeader invitation={invitation} />
      <InviteLead>
        <RoleSummary role={role} sites={invitation.sites.length} />
      </InviteLead>
      <SignedInAs email={signedIn} matches />
      {accept.error ? (
        <Notice tone="error" className="mt-3.5">
          {errorMessage(accept.error)}
        </Notice>
      ) : null}
      <Button variant="primary" size="lg" iconEnd={ArrowRight02Icon} loading={accept.isPending || accept.isSuccess} onClick={join} className="mt-3.5 h-[42px] w-full">
        {m("accept")}
      </Button>
      <InviteNote>{m("expires", { date: expiryOf(invitation.expiresAt) })}</InviteNote>
    </>
  );
}

function WrongAccount({ invitation, email, signedIn, token }: { readonly invitation: InvitationView; readonly email: string; readonly signedIn: string; readonly token: string }) {
  const [busy, setBusy] = useState(false);
  // A full load after signing out, so nothing of the old account (session, cache) carries over.
  const switchAccount = async () => {
    setBusy(true);
    await auth.signOut();
    window.location.assign(`/sign-in?${new URLSearchParams({ next: `/invite/${token}`, email })}`);
  };
  return (
    <>
      <InviteHeader invitation={invitation} />
      <InviteLead>
        {m.rich("sentTo", { email: <b className="font-medium break-all text-ink-2">{email}</b> })}
      </InviteLead>
      <SignedInAs email={signedIn} matches={false} />
      <Button variant="primary" size="lg" loading={busy} onClick={() => void switchAccount()} className="mt-3.5 h-[42px] w-full">
        <span className="min-w-0 truncate">{m("switchTo", { email })}</span>
      </Button>
      <InviteNote>{m("resendHere", { inviter: invitation.invitedByName ?? m("inviter") })}</InviteNote>
    </>
  );
}

function JoinWithNewAccount({
  invitation,
  email,
  token,
  onSigningUp,
}: {
  readonly invitation: InvitationView;
  readonly email: string;
  readonly token: string;
  readonly onSigningUp: (signingUp: boolean) => void;
}) {
  const { joinAfterSignUp } = useJoin(token);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draftPassword, setDraftPassword] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name")).trim();
    const password = String(form.get("password"));
    const weak = newPasswordError(password, { email, name });
    if (weak) {
      setError(weak);
      return;
    }
    setBusy(true);
    setError("");
    onSigningUp(true);
    try {
      await auth.signUp({ name, email, password });
    } catch (failure) {
      setError(failureMessage(failure));
      setBusy(false);
      onSigningUp(false);
      return;
    }
    try {
      await joinAfterSignUp();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      onSigningUp(false);
    }
  };
  return (
    <>
      <InviteHeader invitation={invitation} />
      <InviteLead>{m("lead")}</InviteLead>
      <form onSubmit={(event) => void submit(event)} className="mt-[22px] grid gap-3">
        <Field label={m("email")}>
          <LockedEmail email={email} />
        </Field>
        <Field label={m("name")} htmlFor="invite-name">
          <Input id="invite-name" name="name" size="lg" placeholder={m("namePlaceholder")} autoComplete="name" maxLength={80} required />
        </Field>
        <Field label={m("password")} htmlFor="invite-password">
          <PasswordInput
            id="invite-password"
            name="password"
            size="lg"
            placeholder={m("password")}
            autoComplete="new-password"
            onChange={(event) => setDraftPassword(event.target.value)}
            required
          />
          <PasswordRules password={draftPassword} />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1.5 h-[42px] w-full">
          <span className="min-w-0 truncate">{m("join", { org: invitation.org?.name ?? "" })}</span>
        </Button>
        <TermsConsent action={m("consentAction")} className="mt-1" />
      </form>
      <InviteNote>
        {m("haveAccount")}
        <Link to="/sign-in" search={{ next: `/invite/${token}`, email }}>
          {m("signIn")}
        </Link>
      </InviteNote>
    </>
  );
}

function Unavailable({ invitation, signedIn }: { readonly invitation: InvitationView; readonly signedIn: string | null }) {
  return (
    <>
      <ExpiredMark />
      <h1 className="mt-[22px] text-28 leading-[35px] font-semibold tracking-[-0.02em] text-ink">{m("expired")}</h1>
      <InviteLead>{m("expiredBody", { inviter: invitation.invitedByName ?? m("inviter") })}</InviteLead>
      {signedIn ? <SignedInAs email={signedIn} /> : null}
      <ButtonLink to="/" size="lg" className="mt-3.5 h-[42px] w-full">
        {signedIn ? m("back") : m("signInTallyo")}
      </ButtonLink>
      {signedIn ? <InviteNote>{m("alreadyMember", { org: invitation.org?.name ?? m("thatOrg") })}</InviteNote> : null}
    </>
  );
}
