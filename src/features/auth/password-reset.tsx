import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { requestPasswordReset, resetPassword } from "../../auth/recovery.js";
import { SplitHeading, SplitNote } from "../../components/split-layout.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import { Notice } from "../../components/ui/feedback.js";
import { Field, Input, PasswordInput } from "../../components/ui/field.js";
import { failureMessage, newPasswordError } from "./flow.js";
import { PasswordRules } from "./password-rules.js";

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
        <SplitHeading title="請查看你的信箱">
          如果 <b className="font-semibold text-ink">{sentTo}</b> 有 Tallyo 帳號，重設連結已經寄出，1 小時內有效。
        </SplitHeading>
        <p className="mt-5 text-13.5 leading-[22px] text-mute">
          沒收到的話，看看垃圾郵件匣，或{" "}
          <button type="button" disabled={busy} onClick={() => void send(sentTo)} className="font-medium text-brand hover:underline underline-offset-2 disabled:opacity-50">
            重新寄送
          </button>
          。
        </p>
        {error ? (
          <Notice tone="error" className="mt-[18px]">
            {error}
          </Notice>
        ) : null}
        <ButtonLink to="/sign-in" search={{ email: sentTo }} size="lg" className="mt-7 w-full">
          回到登入
        </ButtonLink>
      </>
    );
  }
  return (
    <>
      <SplitHeading title="重設密碼">輸入你的 Email，我們會寄一封重設連結給你。</SplitHeading>
      <form onSubmit={submit} className="mt-7">
        <Field label="Email" htmlFor="forgot-email">
          <Input id="forgot-email" name="email" type="email" size="lg" placeholder="you@company.com" autoComplete="email" defaultValue={prefill} autoFocus required />
        </Field>
        {error ? (
          <Notice tone="error" className="mt-[18px]">
            {error}
          </Notice>
        ) : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-6 w-full">
          寄送重設連結
        </Button>
      </form>
      <SplitNote>
        想起密碼了？ <Link to="/sign-in" search={{ email: prefill }}>登入</Link>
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
        <SplitHeading title="這個連結已失效">重設連結 1 小時內有效，而且只能用一次。請重新寄一封。</SplitHeading>
        <ButtonLink to="/forgot-password" variant="primary" size="lg" className="mt-7 w-full">
          重新寄送重設連結
        </ButtonLink>
        <SplitNote>
          想起密碼了？ <Link to="/sign-in">登入</Link>
        </SplitNote>
      </>
    );
  }
  if (done) {
    return (
      <>
        <SplitHeading title="密碼已重設">其他裝置上的登入都已登出。用新密碼登入吧。</SplitHeading>
        <ButtonLink to="/sign-in" variant="primary" size="lg" className="mt-7 w-full">
          前往登入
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
      <SplitHeading title="設定新密碼">設定後，其他裝置上的登入都會登出。</SplitHeading>
      <form onSubmit={(event) => void submit(event)} className="mt-7 grid gap-4">
        <Field label="新密碼" htmlFor="reset-password" error={weak && password.length >= 8 ? weak : undefined}>
          <PasswordInput id="reset-password" size="lg" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="設定新密碼" autoComplete="new-password" autoFocus required />
          {weak && password.length >= 8 ? null : <PasswordRules password={password} />}
        </Field>
        <Field label="再輸入一次新密碼" htmlFor="reset-again" error={mismatch ? "兩次輸入的密碼不一樣" : undefined}>
          <PasswordInput id="reset-again" size="lg" value={again} onChange={(event) => setAgain(event.target.value)} placeholder="確認新密碼" autoComplete="new-password" aria-invalid={mismatch} required />
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!password || Boolean(weak) || again !== password} className="mt-2 w-full">
          設定新密碼
        </Button>
      </form>
    </>
  );
}
