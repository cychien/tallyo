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
import { errorMessage } from "../lib/format.js";
import { activeOrg, refusesStoredOrg, setActiveOrg } from "../org.js";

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
  const at = new Date(iso);
  return `${at.getMonth() + 1}/${at.getDate()}`;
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
        接受邀請，前往總覽
      </Button>
      <InviteNote>邀請 {expiryOf(invitation.expiresAt)} 到期。不想加入的話，忽略這封信就好。</InviteNote>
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
        這份邀請是寄給 <b className="font-medium break-all text-ink-2">{email}</b>，請用這個 Email 登入後再接受。
      </InviteLead>
      <SignedInAs email={signedIn} matches={false} />
      <Button variant="primary" size="lg" loading={busy} onClick={() => void switchAccount()} className="mt-3.5 h-[42px] w-full">
        <span className="min-w-0 truncate">改用 {email} 登入</span>
      </Button>
      <InviteNote>想用現在這個帳號加入？請{invitation.invitedByName ?? "邀請你的人"}改寄到這個 Email。</InviteNote>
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
      <InviteLead>設定密碼完成註冊，就會直接加入，不用再建立組織。</InviteLead>
      <form onSubmit={(event) => void submit(event)} className="mt-[22px] grid gap-3">
        <Field label="Email">
          <LockedEmail email={email} />
        </Field>
        <Field label="名字" htmlFor="invite-name">
          <Input id="invite-name" name="name" size="lg" placeholder="你的名字" autoComplete="name" maxLength={80} required />
        </Field>
        <Field label="設定密碼" htmlFor="invite-password">
          <PasswordInput
            id="invite-password"
            name="password"
            size="lg"
            placeholder="設定密碼"
            autoComplete="new-password"
            onChange={(event) => setDraftPassword(event.target.value)}
            required
          />
          <PasswordRules password={draftPassword} />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1.5 h-[42px] w-full">
          <span className="min-w-0 truncate">註冊並加入{invitation.org?.name ?? ""}</span>
        </Button>
        <TermsConsent action="註冊" className="mt-1" />
      </form>
      <InviteNote>
        已經有帳號？
        <Link to="/sign-in" search={{ next: `/invite/${token}`, email }}>
          登入
        </Link>
      </InviteNote>
    </>
  );
}

function Unavailable({ invitation, signedIn }: { readonly invitation: InvitationView; readonly signedIn: string | null }) {
  return (
    <>
      <ExpiredMark />
      <h1 className="mt-[22px] text-28 leading-[35px] font-semibold tracking-[-0.02em] text-ink">這個邀請已經失效</h1>
      <InviteLead>邀請連結 7 天後會過期，被撤回或用過一次也會失效。請{invitation.invitedByName ?? "邀請你的人"}從 Tallyo 再寄一次。</InviteLead>
      {signedIn ? <SignedInAs email={signedIn} /> : null}
      <ButtonLink to="/" size="lg" className="mt-3.5 h-[42px] w-full">
        {signedIn ? "回到 Tallyo" : "登入 Tallyo"}
      </ButtonLink>
      {signedIn ? <InviteNote>已經是成員了？從左上角的組織選單切換到{invitation.org?.name ?? "那個組織"}。</InviteNote> : null}
    </>
  );
}
