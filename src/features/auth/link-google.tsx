import { useActionMutation, useActionQuery, useSession } from "@parlor/client/react";
import { SquareLock02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { auth } from "../../auth/client.js";
import { linkGoogle } from "../../auth/recovery.js";
import { Icon } from "../../components/icon.js";
import { SplitHeading, SplitNote } from "../../components/split-layout.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/feedback.js";
import { Field, PasswordInput } from "../../components/ui/field.js";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "../../components/ui/input-otp.js";
import { messages } from "../../i18n/index.js";
import { useEnterApp } from "./enter-app.js";
import { failureMessage, isWrongPassword } from "./flow.js";

const m = messages({
  "zh-TW": {
    hasAccount: "這個 Email 已有帳號",
    timedOut: "這次 Google 登入逾時了",
    timedOutBody: "為了安全，確認步驟 10 分鐘內有效。請回到登入頁，再用 Google 登入一次。",
    backToSignIn: "回到登入",
    cancel: "取消",
    confirmFirst: "連結 Google 前確認",
    enterCode: "輸入驗證碼",
    codeSent: "我們寄了 6 位數驗證碼到 {email}。輸入後會把 Google 連到這個帳號。",
    passwordBody: "為了確認是你本人，請輸入原帳號的密碼。驗證後會把 Google 連到這個帳號，不會另外建立新帳號。",
    usePassword: "改用密碼驗證",
    useCode: "改用 Email 驗證碼",
    password: "密碼",
    linkedElsewhere: "這個 Google 帳號已經連到另一個 Tallyo 帳號",
    wrongPassword: "密碼不正確。也可以改用 Email 驗證碼確認。",
    forgot: "忘記密碼？",
    passwordPlaceholder: "輸入 Tallyo 密碼",
    verify: "驗證並連結 Google",
    code: "驗證碼",
    resendIn: "沒收到？ {n} 秒後可以重寄",
    resend: "重寄驗證碼",
    linkFailed: "Google 沒有連結成功：{message}。你已經登入了，可以{enter}，之後再試一次。",
    enter: "直接進入 Tallyo",
  },
  "zh-CN": {
    hasAccount: "这个邮箱已有账号",
    timedOut: "本次 Google 登录已超时",
    timedOutBody: "为了安全，确认步骤 10 分钟内有效。请返回登录页，重新用 Google 登录。",
    backToSignIn: "返回登录",
    cancel: "取消",
    confirmFirst: "关联 Google 前请先确认",
    enterCode: "输入验证码",
    codeSent: "我们已向 {email} 发送 6 位验证码。输入后会将 Google 关联到这个账号。",
    passwordBody: "为确认是你本人，请输入原账号的密码。验证后会将 Google 关联到这个账号，不会另外创建新账号。",
    usePassword: "改用密码验证",
    useCode: "改用邮箱验证码",
    password: "密码",
    linkedElsewhere: "这个 Google 账号已关联另一个 Tallyo 账号",
    wrongPassword: "密码不正确。也可以改用邮箱验证码确认。",
    forgot: "忘记密码？",
    passwordPlaceholder: "输入 Tallyo 密码",
    verify: "验证并关联 Google",
    code: "验证码",
    resendIn: "没收到？{n} 秒后可重新发送",
    resend: "重新发送验证码",
    linkFailed: "Google 关联未成功：{message}。你已经登录，可以{enter}，之后再试一次。",
    enter: "直接进入 Tallyo",
  },
  en: {
    hasAccount: "This email already has an account",
    timedOut: "This Google sign-in timed out",
    timedOutBody: "For security, the confirmation step is valid for 10 minutes. Go back to sign in and use Google again.",
    backToSignIn: "Back to sign in",
    cancel: "Cancel",
    confirmFirst: "Confirm before linking Google",
    enterCode: "Enter the code",
    codeSent: "We sent a 6-digit code to {email}. Enter it to link Google to this account.",
    passwordBody: "To confirm it's you, enter the account's password. Once verified, Google is linked to this account; no new account is created.",
    usePassword: "Verify with password instead",
    useCode: "Use an email code instead",
    password: "Password",
    linkedElsewhere: "This Google account is already linked to another Tallyo account",
    wrongPassword: "Wrong password. You can also confirm with an email code.",
    forgot: "Forgot password?",
    passwordPlaceholder: "Enter your Tallyo password",
    verify: "Verify and link Google",
    code: "Code",
    resendIn: { one: "Didn't get it? Resend in {n} second", other: "Didn't get it? Resend in {n} seconds" },
    resend: "Resend code",
    linkFailed: "Google couldn't be linked: {message}. You're signed in, so you can {enter} and try again later.",
    enter: "go straight to Tallyo",
  },
});

const RESEND_AFTER_S = 60;
const CODE_LENGTH = 6;

interface PendingAccount {
  readonly email: string;
  readonly name: string;
  readonly image: string | null;
  readonly hasPassword: boolean;
  /** The Google identity is already known, so it joins without another Google sign-in. */
  readonly joinsDirectly: boolean;
}

/**
 * A Google sign-in stopped at an existing account Google may not join by itself (linking.ts): the
 * person proves the account with its password or a code mailed to it, then Google is linked to it.
 * No second account is made.
 */
export function LinkGoogle({ token, next }: { readonly token: string; readonly next: string }) {
  const pending = useActionQuery("pendingGoogleLink", { token }, { retry: false, staleTime: Infinity });
  // Signing in resets every query; the account on screen must hold still while it does.
  const [held, setHeld] = useState(pending.data);
  if (pending.data && !held) setHeld(pending.data);
  const [method, setMethod] = useState<"password" | "code">("password");
  const signIn = { to: "/sign-in", search: { next } } as const;

  if (!held && pending.isPending) return <SplitHeading title={m("hasAccount")} />;
  if (!held) {
    return (
      <>
        <SplitHeading title={m("timedOut")}>{m("timedOutBody")}</SplitHeading>
        <ButtonLink {...signIn} variant="primary" size="lg" className="mt-7 w-full">
          {m("backToSignIn")}
        </ButtonLink>
      </>
    );
  }
  const account = held;
  const byCode = method === "code" || !account.hasPassword;
  const cancel = (
    <Link {...signIn} className="!font-normal !text-mute">
      {m("cancel")}
    </Link>
  );
  return (
    <>
      <p className="mb-3.5 flex items-center gap-1.5 text-12 font-medium text-[#9a7448]">
        <i className="size-1.5 rounded-full bg-[#d9a256]" />
        {m("confirmFirst")}
      </p>
      {byCode ? (
        <SplitHeading title={m("enterCode")}>
          {m.rich("codeSent", { email: <b className="font-semibold text-ink">{account.email}</b> })}
        </SplitHeading>
      ) : (
        <SplitHeading title={m("hasAccount")}>{m("passwordBody")}</SplitHeading>
      )}
      <AccountCard account={account} />
      {byCode ? <CodeStep account={account} token={token} next={next} /> : <PasswordStep account={account} token={token} next={next} />}
      <SplitNote className="flex justify-center gap-[18px]">
        {byCode && account.hasPassword ? <SwitchMethod onClick={() => setMethod("password")}>{m("usePassword")}</SwitchMethod> : null}
        {byCode ? null : <SwitchMethod onClick={() => setMethod("code")}>{m("useCode")}</SwitchMethod>}
        {cancel}
      </SplitNote>
    </>
  );
}

function SwitchMethod({ onClick, children }: { readonly onClick: () => void; readonly children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-medium text-brand hover:underline underline-offset-2">
      {children}
    </button>
  );
}

function AccountCard({ account }: { readonly account: PendingAccount }) {
  return (
    <div className="mt-6 flex items-center gap-3 rounded-xl bg-white px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--color-line-3)]">
      <Avatar kind="person" name={account.name} image={account.image} size={36} />
      <div className="min-w-0 flex-1">
        <b className="block truncate text-14 font-semibold text-ink">{account.name}</b>
        <span className="block truncate text-12.5 text-mute-2">{account.email}</span>
      </div>
      {account.hasPassword ? (
        <span className="inline-flex h-[22px] shrink-0 items-center gap-[5px] rounded-sm bg-well px-2 text-11.5 font-medium text-mute">
          <Icon icon={SquareLock02Icon} size={12} />
          {m("password")}
        </span>
      ) : null}
    </div>
  );
}

const JOIN_ERRORS: Readonly<Record<string, string>> = {
  invalid_input: m("linkedElsewhere"),
  not_found: m("timedOut"),
};

/**
 * Proven: once the session has flipped to the account (which resets every query), the Google identity
 * the person already signed in with joins it and they go on to `next`, the button busy throughout.
 * Only when Google named no identity does it take a second trip through Google.
 */
function useLinkAfterProof(account: PendingAccount, token: string, next: string) {
  const session = useSession();
  const { mutateAsync: joinGoogle } = useActionMutation("linkPendingGoogle");
  const enterApp = useEnterApp();
  const [stage, setStage] = useState<"proving" | "proven" | "linking">("proving");
  const [error, setError] = useState("");
  const ready = stage === "proven" && session.status === "signed-in";
  useEffect(() => {
    if (!ready) return;
    setStage("linking");
    void (async () => {
      try {
        if (!account.joinsDirectly) {
          await linkGoogle(next, `/sign-in?next=${encodeURIComponent(next)}`);
          return;
        }
        await joinGoogle({ token });
        await enterApp(next);
      } catch (failure) {
        const code = (failure as { readonly code?: unknown }).code;
        setError(typeof code === "string" && JOIN_ERRORS[code] ? JOIN_ERRORS[code] : failureMessage(failure));
        setStage("proving");
      }
    })();
  }, [ready, account.joinsDirectly, joinGoogle, token, next, enterApp]);
  return { linking: stage !== "proving", error, proven: () => setStage("proven") };
}

function PasswordStep({ account, token, next }: { readonly account: PendingAccount; readonly token: string; readonly next: string }) {
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState("");
  const proof = useLinkAfterProof(account, token, next);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setWrong("");
    try {
      await auth.signIn({ email: account.email, password });
    } catch (failure) {
      setWrong(isWrongPassword(failure) ? m("wrongPassword") : failureMessage(failure));
      setBusy(false);
      return;
    }
    proof.proven();
    setBusy(false);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="mt-5">
      <Field
        label={m("password")}
        htmlFor="link-password"
        error={wrong || undefined}
        aside={
          <Link to="/forgot-password" search={{ email: account.email }} className="font-medium text-brand hover:underline underline-offset-2">
            {m("forgot")}
          </Link>
        }
      >
        <PasswordInput id="link-password" name="password" size="lg" placeholder={m("passwordPlaceholder")} autoComplete="current-password" aria-invalid={wrong ? true : undefined} autoFocus required />
      </Field>
      <LinkError message={proof.error} next={next} />
      <Button type="submit" variant="primary" size="lg" loading={busy || proof.linking} className="mt-6 w-full">
        {m("verify")}
      </Button>
    </form>
  );
}

function CodeStep({ account, token, next }: { readonly account: PendingAccount; readonly token: string; readonly next: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(RESEND_AFTER_S);
  const proof = useLinkAfterProof(account, token, next);
  const sent = useRef(false);

  const send = async () => {
    setError("");
    setWait(RESEND_AFTER_S);
    try {
      await auth.emailOtp.send({ email: account.email });
    } catch (failure) {
      setError(failureMessage(failure));
    }
  };
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void send();
  });
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const verify = async (otp: string) => {
    if (busy || proof.linking || otp.length < CODE_LENGTH) return;
    setBusy(true);
    setError("");
    try {
      await auth.emailOtp.signIn({ email: account.email, otp });
    } catch (failure) {
      setError(failureMessage(failure));
      setBusy(false);
      return;
    }
    proof.proven();
    setBusy(false);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void verify(code);
  };
  return (
    <form onSubmit={submit} className="mt-5">
      <Field label={m("code")} htmlFor="link-code" error={error || undefined}>
        <InputOTP
          id="link-code"
          maxLength={CODE_LENGTH}
          value={code}
          onChange={(next) => {
            setCode(next);
            if (error) setError("");
          }}
          onComplete={(otp: string) => void verify(otp)}
          autoComplete="one-time-code"
          aria-invalid={error ? true : undefined}
          autoFocus
        >
          <InputOTPGroup>
            {Array.from({ length: CODE_LENGTH }, (_, index) => (
              <InputOTPSlot key={index} index={index} />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </Field>
      <p className="mt-2 text-12.5 text-mute-2">
        {wait > 0 ? (
          m("resendIn", { n: wait })
        ) : (
          <button type="button" onClick={() => void send()} className="font-medium text-brand hover:underline underline-offset-2">
            {m("resend")}
          </button>
        )}
      </p>
      <LinkError message={proof.error} next={next} />
      <Button type="submit" variant="primary" size="lg" loading={busy || proof.linking} disabled={code.length < CODE_LENGTH} className="mt-6 w-full">
        {m("verify")}
      </Button>
    </form>
  );
}

/** Proven but the link failed: the account is signed in all the same, so it can go on without Google. */
function LinkError({ message, next }: { readonly message: string; readonly next: string }) {
  if (!message) return null;
  return (
    <Notice tone="error" className="mt-[18px]">
      {m.rich("linkFailed", {
        message,
        enter: (
          <a href={next} className="font-medium underline underline-offset-2">
            {m("enter")}
          </a>
        ),
      })}
    </Notice>
  );
}
