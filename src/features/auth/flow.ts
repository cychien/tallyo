import { AuthClientError } from "@parlor/auth/client";
import * as z from "zod";

import { PASSWORD_ERROR_CODES, PASSWORD_MIN, type PasswordIdentity, type PasswordProblem, passwordProblem } from "../../../password.js";
import { messages } from "../../i18n/index.js";

const m = messages({
  "zh-TW": {
    tooShort: "密碼至少要 {min} 個字元",
    tooLong: "密碼太長了",
    needsMix: "密碼要包含字母，以及數字或符號",
    identity: "密碼不能包含你的名字或 Email",
    common: "這個密碼太常見、容易被猜到，請換一個",
    wrong: "Email 或密碼不對，請再試一次",
    exists: "這個 Email 已經有帳號了，請直接登入",
    invalidEmail: "Email 的格式不對",
    unverified: "這個 Email 還沒有驗證",
    invalidToken: "這個重設連結已失效或用過了，請重新寄一封",
    invalidOtp: "驗證碼不對，請再試一次",
    otpExpired: "驗證碼過期了，請重寄一封",
    tooManyAttempts: "錯太多次了，請重寄一封驗證碼",
    tooManyRequests: "嘗試太多次了，請稍後再試",
    failed: "發生錯誤，請再試一次",
  },
  "zh-CN": {
    tooShort: "密码至少需要 {min} 个字符",
    tooLong: "密码太长了",
    needsMix: "密码需要包含字母，以及数字或符号",
    identity: "密码不能包含你的名字或邮箱",
    common: "这个密码太常见，容易被猜到，请换一个",
    wrong: "邮箱或密码错误，请再试一次",
    exists: "这个邮箱已注册，请直接登录",
    invalidEmail: "邮箱格式不正确",
    unverified: "这个邮箱尚未验证",
    invalidToken: "这个重置链接已失效或已被使用，请重新发送",
    invalidOtp: "验证码错误，请再试一次",
    otpExpired: "验证码已过期，请重新发送",
    tooManyAttempts: "错误次数过多，请重新获取验证码",
    tooManyRequests: "尝试次数过多，请稍后再试",
    failed: "出错了，请再试一次",
  },
  en: {
    tooShort: "Use at least {min} characters",
    tooLong: "The password is too long",
    needsMix: "Include letters, plus numbers or symbols",
    identity: "The password can't contain your name or email",
    common: "This password is too common and easy to guess. Choose another",
    wrong: "Wrong email or password. Please try again",
    exists: "This email already has an account. Sign in instead",
    invalidEmail: "That email doesn't look right",
    unverified: "This email isn't verified yet",
    invalidToken: "This reset link has expired or was already used. Request a new one",
    invalidOtp: "Wrong code. Please try again",
    otpExpired: "The code has expired. Request a new one",
    tooManyAttempts: "Too many wrong tries. Request a new code",
    tooManyRequests: "Too many attempts. Please try again later",
    failed: "Something went wrong. Please try again",
  },
});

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
  too_short: m("tooShort", { min: PASSWORD_MIN }),
  too_long: m("tooLong"),
  needs_mix: m("needsMix"),
  contains_identity: m("identity"),
  too_common: m("common"),
};

/** The policy's refusal for a new password, in the app's language, or null when it may be used. */
export function newPasswordError(password: string, identity: PasswordIdentity): string | null {
  const problem = passwordProblem(password, identity);
  return problem ? PASSWORD_MESSAGES[problem] : null;
}

const AUTH_ERRORS: Readonly<Record<string, string>> = {
  INVALID_EMAIL_OR_PASSWORD: m("wrong"),
  USER_ALREADY_EXISTS: m("exists"),
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: m("exists"),
  INVALID_EMAIL: m("invalidEmail"),
  EMAIL_NOT_VERIFIED: m("unverified"),
  INVALID_TOKEN: m("invalidToken"),
  INVALID_OTP: m("invalidOtp"),
  OTP_EXPIRED: m("otpExpired"),
  TOO_MANY_ATTEMPTS: m("tooManyAttempts"),
  TOO_MANY_REQUESTS: m("tooManyRequests"),
  ...Object.fromEntries(Object.entries(PASSWORD_ERROR_CODES).map(([problem, code]) => [code, PASSWORD_MESSAGES[problem as PasswordProblem]])),
};

/** Better Auth's codes in plain words; anything else keeps the server's own message. */
export function failureMessage(failure: unknown): string {
  if (!(failure instanceof AuthClientError)) return m("failed");
  return (failure.code && AUTH_ERRORS[failure.code]) || failure.message;
}

export function isWrongPassword(failure: unknown): boolean {
  return failure instanceof AuthClientError && failure.code === "INVALID_EMAIL_OR_PASSWORD";
}
