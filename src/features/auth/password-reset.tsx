import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { requestPasswordReset, resetPassword } from "../../auth/recovery.js";
import { SplitHeading, SplitNote } from "../../components/split-layout.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/feedback.js";
import { Field, Input, PasswordInput } from "../../components/ui/field.js";
import { messages, t } from "../../i18n/index.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";
import { failureMessage, newPasswordError } from "./flow.js";
import { PasswordRules } from "./password-rules.js";

const m = messages({
  "zh-TW": {
    checkInbox: "請查看你的信箱",
    sent: "如果 {email} 有 Tallyo 帳號，重設連結已經寄出，1 小時內有效。",
    notReceived: "沒收到的話，看看垃圾郵件匣，或 {resend}。",
    resend: "重新寄送",
    backToSignIn: "回到登入",
    resetTitle: "重設密碼",
    resetBody: "輸入你的 Email，我們會寄一封重設連結給你。",
    sendLink: "寄送重設連結",
    remembered: "想起密碼了？",
    signIn: "登入",
    expiredTitle: "這個連結已失效",
    expiredBody: "重設連結 1 小時內有效，而且只能用一次。請重新寄一封。",
    resendLink: "重新寄送重設連結",
    doneTitle: "密碼已重設",
    doneBody: "其他裝置上的登入都已登出。用新密碼登入吧。",
    toSignIn: "前往登入",
    newTitle: "設定新密碼",
    newBody: "設定後，其他裝置上的登入都會登出。",
    newPassword: "新密碼",
    again: "再輸入一次新密碼",
    mismatch: "兩次輸入的密碼不一樣",
    confirm: "確認新密碼",
  },
  "zh-CN": {
    checkInbox: "请查看你的邮箱",
    sent: "如果 {email} 注册了 Tallyo 账号，重置链接已发出，1 小时内有效。",
    notReceived: "没收到的话，请检查垃圾邮件，或{resend}。",
    resend: "重新发送",
    backToSignIn: "返回登录",
    resetTitle: "重置密码",
    resetBody: "输入你的邮箱，我们会向你发送重置链接。",
    sendLink: "发送重置链接",
    remembered: "想起密码了？",
    signIn: "登录",
    expiredTitle: "这个链接已失效",
    expiredBody: "重置链接 1 小时内有效，且只能使用一次。请重新发送。",
    resendLink: "重新发送重置链接",
    doneTitle: "密码已重置",
    doneBody: "其他设备上的登录已全部退出。用新密码登录吧。",
    toSignIn: "前往登录",
    newTitle: "设置新密码",
    newBody: "设置后，其他设备上的登录都会退出。",
    newPassword: "新密码",
    again: "再输入一次新密码",
    mismatch: "两次输入的密码不一样",
    confirm: "确认新密码",
  },
  en: {
    checkInbox: "Check your inbox",
    sent: "If {email} has a Tallyo account, a reset link is on its way. It's valid for 1 hour.",
    notReceived: "Didn't get it? Check your spam folder, or {resend}.",
    resend: "send it again",
    backToSignIn: "Back to sign in",
    resetTitle: "Reset your password",
    resetBody: "Enter your email and we'll send you a reset link.",
    sendLink: "Send reset link",
    remembered: "Remembered your password?",
    signIn: "Sign in",
    expiredTitle: "This link is no longer valid",
    expiredBody: "Reset links are valid for 1 hour and work only once. Request a new one.",
    resendLink: "Send a new reset link",
    doneTitle: "Password reset",
    doneBody: "You've been signed out on other devices. Sign in with your new password.",
    toSignIn: "Go to sign in",
    newTitle: "Set a new password",
    newBody: "Once it's set, you'll be signed out on other devices.",
    newPassword: "New password",
    again: "Enter the new password again",
    mismatch: "The passwords don't match",
    confirm: "Confirm new password",
  },
});

/** Asks for the address and mails a reset link; says the same whether or not it has an account. */
export function ForgotPassword({ email: prefill }: { readonly email: string | undefined }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (email: string) => {
    setBusy(true);
    setError("");
    try {
      await requestPasswordReset(email);
      setSentTo(email);
    } catch (failure) {
      setError(failureMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(String(new FormData(event.currentTarget).get("email")).trim());
  };

  if (sentTo) {
    return (
      <>
        <SplitHeading title={m("checkInbox")}>
          {m.rich("sent", { email: <b className="font-semibold text-ink">{sentTo}</b> })}
        </SplitHeading>
        <p className="mt-5 text-13.5 leading-[22px] text-mute">
          {m.rich("notReceived", {
            resend: (
              <button type="button" disabled={busy} onClick={() => void send(sentTo)} className="font-medium text-brand hover:underline underline-offset-2 disabled:opacity-50">
                {m("resend")}
              </button>
            ),
          })}
        </p>
        {error ? (
          <Notice tone="error" className="mt-[18px]">
            {error}
          </Notice>
        ) : null}
        <ButtonLink to="/sign-in" search={{ email: sentTo }} size="lg" className="mt-7 w-full">
          {m("backToSignIn")}
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <SplitHeading title={m("resetTitle")}>{m("resetBody")}</SplitHeading>
      <form onSubmit={submit} className="mt-7">
        <Field label={t("field.email")} htmlFor="forgot-email">
          <Input id="forgot-email" name="email" type="email" size="lg" placeholder="you@company.com" autoComplete="email" defaultValue={prefill} autoFocus required />
        </Field>
        {error ? (
          <Notice tone="error" className="mt-[18px]">
            {error}
          </Notice>
        ) : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-6 w-full">
          {m("sendLink")}
        </Button>
      </form>
      {PREVIEW ? <Notice className="mt-5">{previewOff("email")}</Notice> : null}
      <SplitNote>
        {m("remembered")} <Link to="/sign-in" search={{ email: prefill }}>{m("signIn")}</Link>
      </SplitNote>
    </>
  );
}

/** Where the emailed link lands: a new password, or why the link no longer works. */
export function ResetPassword({ token, error: linkError }: { readonly token: string | undefined; readonly error: string | undefined }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const weak = password.length > 0 ? newPasswordError(password, {}) : null;
  const mismatch = again.length > 0 && again !== password;

  if (!token || linkError) {
    return (
      <>
        <SplitHeading title={m("expiredTitle")}>{m("expiredBody")}</SplitHeading>
        <ButtonLink to="/forgot-password" variant="primary" size="lg" className="mt-7 w-full">
          {m("resendLink")}
        </ButtonLink>
        <SplitNote>
          {m("remembered")} <Link to="/sign-in">{m("signIn")}</Link>
        </SplitNote>
      </>
    );
  }
  if (done) {
    return (
      <>
        <SplitHeading title={m("doneTitle")}>{m("doneBody")}</SplitHeading>
        <ButtonLink to="/sign-in" variant="primary" size="lg" className="mt-7 w-full">
          {m("toSignIn")}
        </ButtonLink>
      </>
    );
  }
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (weak || mismatch) return;
    setBusy(true);
    setError("");
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (failure) {
      setError(failureMessage(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <SplitHeading title={m("newTitle")}>{m("newBody")}</SplitHeading>
      <form onSubmit={(event) => void submit(event)} className="mt-7 grid gap-4">
        <Field label={m("newPassword")} htmlFor="reset-password" error={weak && password.length >= 8 ? weak : undefined}>
          <PasswordInput id="reset-password" size="lg" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={m("newTitle")} autoComplete="new-password" autoFocus required />
          {weak && password.length >= 8 ? null : <PasswordRules password={password} />}
        </Field>
        <Field label={m("again")} htmlFor="reset-again" error={mismatch ? m("mismatch") : undefined}>
          <PasswordInput id="reset-again" size="lg" value={again} onChange={(event) => setAgain(event.target.value)} placeholder={m("confirm")} autoComplete="new-password" aria-invalid={mismatch} required />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!password || Boolean(weak) || again !== password} className="mt-2 w-full">
          {m("newTitle")}
        </Button>
      </form>
    </>
  );
}
