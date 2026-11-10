/**
 * What a new password must satisfy, shared by the forms (live hints) and Better Auth's hook (auth.ts),
 * which enforces it on every path that sets a password. Length and a mix of character kinds are the
 * visible rules; on top, a password that is common, a keyboard or alphabet run, a repeat, or the
 * person's own name or email is refused, since those are the first guesses an attacker tries.
 */

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export type PasswordProblem = "too_short" | "too_long" | "needs_mix" | "contains_identity" | "too_common";

/** The error code Better Auth answers with when the policy refuses a password (auth.ts). */
export const PASSWORD_ERROR_CODES: Readonly<Record<PasswordProblem, string>> = {
  too_short: "PASSWORD_TOO_SHORT",
  too_long: "PASSWORD_TOO_LONG",
  needs_mix: "PASSWORD_NEEDS_MIX",
  contains_identity: "PASSWORD_CONTAINS_IDENTITY",
  too_common: "PASSWORD_TOO_COMMON",
};

export interface PasswordIdentity {
  readonly email?: string | null | undefined;
  readonly name?: string | null | undefined;
}

export interface PasswordChecks {
  readonly length: boolean;
  readonly mix: boolean;
}

const LETTER = /\p{L}/u;
const DIGIT_OR_SYMBOL = /[^\p{L}]/u;

export function passwordChecks(password: string): PasswordChecks {
  return {
    length: password.length >= PASSWORD_MIN,
    mix: LETTER.test(password) && DIGIT_OR_SYMBOL.test(password),
  };
}

export function passwordProblem(password: string, identity: PasswordIdentity = {}): PasswordProblem | null {
  if (password.length > PASSWORD_MAX) return "too_long";
  const checks = passwordChecks(password);
  if (!checks.length) return "too_short";
  if (!checks.mix) return "needs_mix";
  const lower = password.toLowerCase();
  if (identityParts(identity).some((part) => lower.includes(part))) return "contains_identity";
  if (guessable(lower)) return "too_common";
  return null;
}

function identityParts({ email, name }: PasswordIdentity): string[] {
  const local = email?.split("@")[0]?.toLowerCase() ?? "";
  const words = (name ?? "").toLowerCase().split(/\s+/);
  return [local, ...words].filter((part) => part.length >= 3);
}

const KEYBOARD_RUNS = ["1234567890", "qwertyuiop", "asdfghjkl", "zxcvbnm", "1qaz2wsx3edc4rfv", "zaq12wsxcde3", "qazwsxedc"];

const COMMON_WORDS = new Set([
  "password", "passw0rd", "p@ssword", "p@ssw0rd", "qwerty", "qwer", "asdf", "zxcv", "abc", "abcd", "admin", "administrator",
  "welcome", "letmein", "iloveyou", "woaini", "love", "trustno", "monkey", "dragon", "master", "shadow", "sunshine",
  "princess", "football", "baseball", "superman", "batman", "starwars", "whatever", "computer", "internet", "login",
  "user", "test", "guest", "hello", "secret", "changeme", "default", "tallyo",
]);

const COMMON_PASSWORDS = new Set([
  "1q2w3e4r", "1q2w3e4r5t", "1qaz2wsx", "1qazxsw2", "zaq12wsx", "qwer1234", "1234qwer", "abcd1234", "abc12345", "a1234567",
  "a12345678", "a123456789", "aa123456", "aa12345678", "qq123456", "123qweasd", "qweasdzxc", "asd12345", "q1w2e3r4",
  "1a2b3c4d", "5201314", "woaini1314", "520520520", "12qwaszx", "123abc456", "abc123456", "asdf1234", "zxcv1234",
]);

function guessable(lower: string): boolean {
  if (COMMON_PASSWORDS.has(lower) || patterned(lower)) return true;
  const letters = lower.replace(/[^\p{L}]/gu, "");
  const rest = lower.replace(/\p{L}/gu, "");
  const base = lower.replace(/[^\p{L}]+$/u, "").replace(/^[^\p{L}]+/u, "");
  if (COMMON_WORDS.has(base) || patterned(base)) return true;
  return letters.length <= 2 && patterned(rest);
}

/** A repeat (aaaa, 1212, abcabc), an alphabet or digit run either way (abcd, 4321), or a keyboard run (qwer, 1qaz). */
function patterned(text: string): boolean {
  if (text.length < 3) return false;
  if (/^(.{1,4})\1+$/u.test(text)) return true;
  if (KEYBOARD_RUNS.some((row) => row.includes(text) || [...row].reverse().join("").includes(text))) return true;
  const steps = new Set<number>();
  for (let i = 1; i < text.length; i++) steps.add(text.charCodeAt(i) - text.charCodeAt(i - 1));
  return steps.size === 1 && [...steps].every((step) => Math.abs(step) === 1);
}
