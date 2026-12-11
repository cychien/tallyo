import { useActionQuery, useSession } from "@parlor/client/react";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { auth } from "../../auth/client.js";
import { Button } from "../../components/ui/button.js";
import { Field, Input, PasswordInput } from "../../components/ui/field.js";
import { Notice } from "../../components/ui/feedback.js";
import { SplitHeading, SplitNote } from "../../components/split-layout.js";
import { messages, t } from "../../i18n/index.js";
import { PREVIEW, previewOff } from "../../lib/preview.js";
import { GoogleButton, OrDivider } from "./google.js";
import { type AuthSearch, failureMessage, newPasswordError, resumesAuthorization, safeNext } from "./flow.js";
import { useEnterApp } from "./enter-app.js";
import { PasswordRules } from "./password-rules.js";
import { TermsConsent } from "../../components/legal.js";

const m = messages({
  "zh-TW": {
    notLinked: "這個 Email 已經用密碼註冊過了，請用 Email 和密碼登入",
    denied: "你取消了 Google 登入",
    googleFailed: "Google 登入沒有完成，請再試一次",
    signUpTitle: "建立 Tallyo 帳號",
    signInTitle: "歡迎回來",
    signUpBody: "免費開始使用，先試用 Growth 方案 14 天，不用信用卡。",
    signInBody: "登入以查看你的網站數據。",
    orEmail: "或使用 Email",
    name: "名字",
    namePlaceholder: "你的名字",
    password: "密碼",
    forgot: "忘記密碼？",
    setPassword: "設定密碼",
    enterPassword: "輸入密碼",
    createAccount: "建立帳號",
    signIn: "登入",
    consentAction: "建立帳號",
    haveAccount: "已經有帳號了？",
    noAccount: "還沒有帳號？",
  },
  "zh-CN": {
    notLinked: "这个邮箱已用密码注册过，请用邮箱和密码登录",
    denied: "你取消了 Google 登录",
    googleFailed: "Google 登录没有完成，请再试一次",
    signUpTitle: "创建 Tallyo 账号",
    signInTitle: "欢迎回来",
    signUpBody: "免费开始使用，先试用 Growth 方案 14 天，无需信用卡。",
    signInBody: "登录以查看你的网站数据。",
    orEmail: "或使用邮箱",
    name: "名字",
    namePlaceholder: "你的名字",
    password: "密码",
    forgot: "忘记密码？",
    setPassword: "设置密码",
    enterPassword: "输入密码",
    createAccount: "创建账号",
    signIn: "登录",
    consentAction: "创建账号",
    haveAccount: "已经有账号了？",
    noAccount: "还没有账号？",
  },
  en: {
    notLinked: "This email is already registered with a password. Sign in with your email and password",
    denied: "You cancelled Google sign-in",
    googleFailed: "Google sign-in didn't finish. Please try again",
    signUpTitle: "Create your Tallyo account",
    signInTitle: "Welcome back",
    signUpBody: "Start for free with a 14-day trial of the Growth plan. No credit card required.",
    signInBody: "Sign in to see your site's numbers.",
    orEmail: "or use email",
    name: "Name",
    namePlaceholder: "Your name",
    password: "Password",
    forgot: "Forgot password?",
    setPassword: "Set a password",
    enterPassword: "Enter your password",
    createAccount: "Create account",
    signIn: "Sign in",
    consentAction: "creating an account",
    haveAccount: "Already have an account?",
    noAccount: "Don't have an account?",
  },
});

const SOCIAL_ERRORS: Readonly<Record<string, string>> = {
  account_not_linked: m("notLinked"),
  access_denied: m("denied"),
};

/** Sign-in and sign-up share one form: sign-up adds a name, and each links to the other. */
export function AuthForm({ mode, search }: { readonly mode: "sign-in" | "sign-up"; readonly search: AuthSearch }) {
  const session = useSession();
  const options = useActionQuery("authOptions", {}, { retry: false, staleTime: Infinity });
  // Signing in resets the query cache; keep the last answer so the Google button does not blink out meanwhile.
  const knownGoogle = useRef(false);
  if (options.data) knownGoogle.current = options.data.google;
  const google = knownGoogle.current;
  const [error, setError] = useState(search.error ? (SOCIAL_ERRORS[search.error] ?? m("googleFailed")) : "");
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
      <SplitHeading title={signingUp ? m("signUpTitle") : m("signInTitle")}>{signingUp ? m("signUpBody") : m("signInBody")}</SplitHeading>
      {google ? (
        <>
          <GoogleButton className="mt-7" callbackURL={resumesAuthorization() ? window.location.href : next} onError={setError} />
          <OrDivider>{m("orEmail")}</OrDivider>
        </>
      ) : null}
      <form onSubmit={(event) => void submit(event)} className={google ? undefined : "mt-7"}>
        <div className="grid gap-4">
          {signingUp ? (
            <Field label={m("name")} htmlFor="auth-name">
              <Input id="auth-name" name="name" size="lg" placeholder={m("namePlaceholder")} autoComplete="name" required maxLength={80} />
            </Field>
          ) : null}
          <Field label={t("field.email")} htmlFor="auth-email">
            <Input id="auth-email" name="email" type="email" size="lg" placeholder="you@company.com" autoComplete="email" defaultValue={search.email} required />
          </Field>
          <Field
            label={m("password")}
            htmlFor="auth-password"
            aside={
              signingUp ? undefined : (
                <Link to="/forgot-password" search={() => ({ email: forgotEmail() })} className="font-medium text-brand hover:underline underline-offset-2">
                  {m("forgot")}
                </Link>
              )
            }
          >
            <PasswordInput
              id="auth-password"
              name="password"
              size="lg"
              placeholder={signingUp ? m("setPassword") : m("enterPassword")}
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
          {signingUp ? m("createAccount") : m("signIn")}
        </Button>
        {signingUp ? <TermsConsent action={m("consentAction")} className="mt-4" /> : null}
      </form>
      {PREVIEW ? <Notice className="mt-5">{`${previewOff("google")} ${previewOff("email")}`}</Notice> : null}
      <SplitNote>
        {signingUp ? m("haveAccount") : m("noAccount")}{" "}
        {signingUp ? (
          <Link to="/sign-in" search={other}>
            {m("signIn")}
          </Link>
        ) : (
          <Link to="/sign-up" search={other}>
            {m("createAccount")}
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
