import { useActionQuery, useSession } from "@parlor/client/react";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { auth } from "../../auth/client.js";
import { Button } from "../../components/ui/button.js";
import { Field, Input, PasswordInput } from "../../components/ui/field.js";
import { Notice } from "../../components/ui/feedback.js";
import { SplitHeading, SplitNote } from "../../components/split-layout.js";
import { GoogleButton, OrDivider } from "./google.js";
import { type AuthSearch, failureMessage, newPasswordError, resumesAuthorization, safeNext } from "./flow.js";
import { useEnterApp } from "./enter-app.js";
import { PasswordRules } from "./password-rules.js";
import { TermsConsent } from "../../components/legal.js";

const SOCIAL_ERRORS: Readonly<Record<string, string>> = {
  account_not_linked: "這個 Email 已經用密碼註冊過了，請用 Email 和密碼登入",
  access_denied: "你取消了 Google 登入",
};

/** Sign-in and sign-up share one form: sign-up adds a name, and each links to the other. */
export function AuthForm({ mode, search }: { readonly mode: "sign-in" | "sign-up"; readonly search: AuthSearch }) {
  const session = useSession();
  const options = useActionQuery("authOptions", {}, { retry: false, staleTime: Infinity });
  // Signing in resets the query cache; keep the last answer so the Google button does not blink out meanwhile.
  const knownGoogle = useRef(false);
  if (options.data) knownGoogle.current = options.data.google;
  const google = knownGoogle.current;
  const [error, setError] = useState(search.error ? (SOCIAL_ERRORS[search.error] ?? "Google 登入沒有完成，請再試一次") : "");
  const [busy, setBusy] = useState(false);
  const [draftPassword, setDraftPassword] = useState("");
  const next = safeNext(search.next);
  const signingUp = mode === "sign-up";
  const enterApp = useEnterApp();
  const entering = busy && session.status === "signed-in" && !resumesAuthorization();

  useEffect(() => {
    if (entering) void enterApp(next);
  }, [entering, enterApp, next]);

  if (session.status === "anonymous") return <Navigate to="/" replace />;
  if (session.status === "signed-in" && !busy && !resumesAuthorization()) return <Redirect href={next} />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const name = signingUp ? String(form.get("name")).trim() : "";
    const weak = signingUp ? newPasswordError(password, { email, name }) : null;
    if (weak) {
      setError(weak);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (signingUp) await auth.signUp({ name, email, password });
      else await auth.signIn({ email, password });
      // The form stays up and busy: once the session store flips to signed-in, enterApp takes it to `next` in one step.
      if (resumesAuthorization()) setBusy(false);
    } catch (failure) {
      setError(failureMessage(failure));
      setBusy(false);
    }
  };

  const other = { next: search.next, email: search.email };
  const forgotEmail = () => (document.getElementById("auth-email") as HTMLInputElement | null)?.value.trim() || search.email;

  return (
    <>
      <SplitHeading title={signingUp ? "建立 Tallyo 帳號" : "歡迎回來"}>{signingUp ? "14 天免費試用，不用信用卡。" : "登入以查看你的網站數據。"}</SplitHeading>
      {google ? (
        <>
          <GoogleButton className="mt-7" callbackURL={resumesAuthorization() ? window.location.href : next} onError={setError} />
          <OrDivider>或使用 Email</OrDivider>
        </>
      ) : null}
      <form onSubmit={(event) => void submit(event)} className={google ? undefined : "mt-7"}>
        <div className="grid gap-4">
          {signingUp ? (
            <Field label="名字" htmlFor="auth-name">
              <Input id="auth-name" name="name" size="lg" placeholder="你的名字" autoComplete="name" required maxLength={80} />
            </Field>
          ) : null}
          <Field label="Email" htmlFor="auth-email">
            <Input id="auth-email" name="email" type="email" size="lg" placeholder="you@company.com" autoComplete="email" defaultValue={search.email} required />
          </Field>
          <Field
            label="密碼"
            htmlFor="auth-password"
            aside={
              signingUp ? undefined : (
                <Link to="/forgot-password" search={() => ({ email: forgotEmail() })} className="font-medium text-brand hover:underline underline-offset-2">
                  忘記密碼？
                </Link>
              )
            }
          >
            <PasswordInput
              id="auth-password"
              name="password"
              size="lg"
              placeholder={signingUp ? "設定密碼" : "輸入密碼"}
              autoComplete={signingUp ? "new-password" : "current-password"}
              onChange={(event) => setDraftPassword(event.target.value)}
              required
            />
            {signingUp ? <PasswordRules password={draftPassword} /> : null}
          </Field>
        </div>
        {error ? (
          <Notice tone="error" className="mt-[18px]">
            {error}
          </Notice>
        ) : null}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-6 w-full">
          {signingUp ? "建立帳號" : "登入"}
        </Button>
        {signingUp ? <TermsConsent action="建立帳號" className="mt-4" /> : null}
      </form>
      <SplitNote>
        {signingUp ? "已經有帳號了？" : "還沒有帳號？"}{" "}
        {signingUp ? (
          <Link to="/sign-in" search={other}>
            登入
          </Link>
        ) : (
          <Link to="/sign-up" search={other}>
            建立帳號
          </Link>
        )}
      </SplitNote>
    </>
  );
}

function Redirect({ href }: { readonly href: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ href, replace: true });
  }, [href, navigate]);
  return null;
}
