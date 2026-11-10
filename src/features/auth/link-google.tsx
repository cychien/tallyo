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
import { useEnterApp } from "./enter-app.js";
import { failureMessage } from "./flow.js";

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

  if (!held && pending.isPending) return <SplitHeading title="這個 Email 已有帳號" />;
  if (!held) {
    return (
      <>
        <SplitHeading title="這次 Google 登入逾時了">為了安全，確認步驟 10 分鐘內有效。請回到登入頁，再用 Google 登入一次。</SplitHeading>
        <ButtonLink {...signIn} variant="primary" size="lg" className="mt-7 w-full">
          回到登入
        </ButtonLink>
      </>
    );
  }
  const account = held;
  const byCode = method === "code" || !account.hasPassword;
  const cancel = (
    <Link {...signIn} className="!font-normal !text-mute">
      取消
    </Link>
  );
  return (
    <>
      <p className="mb-3.5 flex items-center gap-1.5 text-12 font-medium text-[#9a7448]">
        <i className="size-1.5 rounded-full bg-[#d9a256]" />
        連結 Google 前確認
      </p>
      {byCode ? (
        <SplitHeading title="輸入驗證碼">
          我們寄了 6 位數驗證碼到 <b className="font-semibold text-ink">{account.email}</b>。輸入後會把 Google 連到這個帳號。
        </SplitHeading>
      ) : (
        <SplitHeading title="這個 Email 已有帳號">為了確認是你本人，請輸入原帳號的密碼。驗證後會把 Google 連到這個帳號，不會另外建立新帳號。</SplitHeading>
      )}
      <AccountCard account={account} />
      {byCode ? <CodeStep account={account} token={token} next={next} /> : <PasswordStep account={account} token={token} next={next} />}
      <SplitNote className="flex justify-center gap-[18px]">
        {byCode && account.hasPassword ? <SwitchMethod onClick={() => setMethod("password")}>改用密碼驗證</SwitchMethod> : null}
        {byCode ? null : <SwitchMethod onClick={() => setMethod("code")}>改用 Email 驗證碼</SwitchMethod>}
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
          密碼
        </span>
      ) : null}
    </div>
  );
}

const JOIN_ERRORS: Readonly<Record<string, string>> = {
  invalid_input: "這個 Google 帳號已經連到另一個 Tallyo 帳號",
  not_found: "這次 Google 登入逾時了",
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
      setWrong(failureMessage(failure) === "Email 或密碼不對，請再試一次" ? "密碼不正確。也可以改用 Email 驗證碼確認。" : failureMessage(failure));
      setBusy(false);
      return;
    }
    proof.proven();
    setBusy(false);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="mt-5">
      <Field
        label="密碼"
        htmlFor="link-password"
        error={wrong || undefined}
        aside={
          <Link to="/forgot-password" search={{ email: account.email }} className="font-medium text-brand hover:underline underline-offset-2">
            忘記密碼？
          </Link>
        }
      >
        <PasswordInput id="link-password" name="password" size="lg" placeholder="輸入 Tallyo 密碼" autoComplete="current-password" aria-invalid={wrong ? true : undefined} autoFocus required />
      </Field>
      <LinkError message={proof.error} next={next} />
      <Button type="submit" variant="primary" size="lg" loading={busy || proof.linking} className="mt-6 w-full">
        驗證並連結 Google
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
      <Field label="驗證碼" htmlFor="link-code" error={error || undefined}>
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
          `沒收到？ ${wait} 秒後可以重寄`
        ) : (
          <button type="button" onClick={() => void send()} className="font-medium text-brand hover:underline underline-offset-2">
            重寄驗證碼
          </button>
        )}
      </p>
      <LinkError message={proof.error} next={next} />
      <Button type="submit" variant="primary" size="lg" loading={busy || proof.linking} disabled={code.length < CODE_LENGTH} className="mt-6 w-full">
        驗證並連結 Google
      </Button>
    </form>
  );
}

/** Proven but the link failed: the account is signed in all the same, so it can go on without Google. */
function LinkError({ message, next }: { readonly message: string; readonly next: string }) {
  if (!message) return null;
  return (
    <Notice tone="error" className="mt-[18px]">
      Google 沒有連結成功：{message}。你已經登入了，可以
      <a href={next} className="ml-1 font-medium underline underline-offset-2">
        直接進入 Tallyo
      </a>
      ，之後再試一次。
    </Notice>
  );
}
