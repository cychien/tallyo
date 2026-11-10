import { AuthClientError } from "@parlor/auth/client";

const AUTH_PATH = "/_parlor/auth";

/**
 * Better Auth's endpoints the Parlor client does not wrap, called as it calls the rest: through the
 * auth server's own rate limits and password policy, which an action calling its server API skips.
 */
async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${AUTH_PATH}${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as { readonly code?: string; readonly message?: string };
  if (!response.ok) throw new AuthClientError(data.message ?? response.statusText, response.status, data.code ?? (response.status === 429 ? "TOO_MANY_REQUESTS" : undefined));
  return data as T;
}

/** Mails a reset link when the address has an account; answers the same either way. */
export async function requestPasswordReset(email: string): Promise<void> {
  await post("/request-password-reset", { email, redirectTo: `${window.location.origin}/reset-password` });
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await post("/reset-password", { token, newPassword });
}

/** Links Google to the signed-in account: off to Google, back at `callbackURL`. */
export async function linkGoogle(callbackURL: string, errorCallbackURL: string): Promise<void> {
  const { url } = await post<{ readonly url: string }>("/link-social", { provider: "google", callbackURL, errorCallbackURL, disableRedirect: true });
  window.location.assign(url);
}
