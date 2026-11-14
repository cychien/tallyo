import { AuthClientError } from "@parlor/auth/client";
import * as z from "zod";

import { PASSWORD_ERROR_CODES, PASSWORD_MIN, type PasswordIdentity, type PasswordProblem, passwordProblem } from "../../../password.js";

/** A Google sign-in stopped at an existing account it may not join by itself; `error_description` names it (linking.ts). */
export const LINK_NEEDS_VERIFICATION = "link_needs_verification";

/** `next` is where to go once signed in; `email` prefills the form, as an invitation link does. */
export const authSearchSchema = z.object({
  next: z.string().optional().catch(undefined),
  email: z.string().optional().catch(undefined),
  error: z.string().optional().catch(undefined),
  /** A stopped Google sign-in's pending link token (linking.ts), next to `error`. */
  error_description: z.string().optional().catch(undefined),
  /** The website's sign-up form sends the visitor's site; onboarding then starts with it filled in. */
  site: z.string().max(253).optional().catch(undefined),
});

export type AuthSearch = z.infer<typeof authSearchSchema>;

/** Only a path on this site, so a crafted link cannot send someone elsewhere after signing in. */
export function safeNext(next: string | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

/**
 * Where sign-up leads: an explicit `next`, else, when the website sent a site, adding that site, so
 * the domain typed on the website is already in place.
 */
export function signUpNext(search: AuthSearch): string | undefined {
  if (search.next || !search.site?.trim()) return search.next;
  return `/onboarding/site?${new URLSearchParams({ domain: search.site.trim() }).toString()}`;
}

/** An MCP client's authorization comes back to sign-in with a signed query to resume after sign-in. */
export function resumesAuthorization(search: string = window.location.search): boolean {
  return new URLSearchParams(search).has("sig");
}

export const PASSWORD_MESSAGES: Readonly<Record<PasswordProblem, string>> = {
  too_short: `密碼至少要 ${PASSWORD_MIN} 個字元`,
  too_long: "密碼太長了",
  needs_mix: "密碼要包含字母，以及數字或符號",
  contains_identity: "密碼不能包含你的名字或 Email",
  too_common: "這個密碼太常見、容易被猜到，請換一個",
};

/** The policy's refusal for a new password, in zh-TW, or null when it may be used. */
export function newPasswordError(password: string, identity: PasswordIdentity): string | null {
  const problem = passwordProblem(password, identity);
  return problem ? PASSWORD_MESSAGES[problem] : null;
}

const AUTH_ERRORS: Readonly<Record<string, string>> = {
  INVALID_EMAIL_OR_PASSWORD: "Email 或密碼不對，請再試一次",
  USER_ALREADY_EXISTS: "這個 Email 已經有帳號了，請直接登入",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "這個 Email 已經有帳號了，請直接登入",
  INVALID_EMAIL: "Email 的格式不對",
  EMAIL_NOT_VERIFIED: "這個 Email 還沒有驗證",
  INVALID_TOKEN: "這個重設連結已失效或用過了，請重新寄一封",
  INVALID_OTP: "驗證碼不對，請再試一次",
  OTP_EXPIRED: "驗證碼過期了，請重寄一封",
  TOO_MANY_ATTEMPTS: "錯太多次了，請重寄一封驗證碼",
  TOO_MANY_REQUESTS: "嘗試太多次了，請稍後再試",
  ...Object.fromEntries(Object.entries(PASSWORD_ERROR_CODES).map(([problem, code]) => [code, PASSWORD_MESSAGES[problem as PasswordProblem]])),
};

/** Better Auth's codes in plain zh-TW; anything else keeps the server's own message. */
export function failureMessage(failure: unknown): string {
  if (!(failure instanceof AuthClientError)) return "發生錯誤，請再試一次";
  return (failure.code && AUTH_ERRORS[failure.code]) || failure.message;
}
