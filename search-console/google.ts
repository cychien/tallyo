/**
 * Google behind the Search Console integration, over plain `fetch`: the OAuth web flow that grants
 * read access to a person's Search Console properties, and the two Search Console calls Tallyo makes.
 * It reuses the sign-in client (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) with its own redirect URI,
 * `<origin>/integrations/google/callback`, which the client must list.
 */
export interface SearchConsoleApi {
  /** Where to send the person to grant access; `state` comes back to the callback as is. */
  authorizationUrl(state: string): string;
  /** Trades the callback's code for a refresh token and the Google account it belongs to. */
  exchange(code: string): Promise<Grant>;
  accessToken(refreshToken: string): Promise<string>;
  revoke(refreshToken: string): Promise<void>;
  /** The properties the account can read: `sc-domain:example.com` or `https://www.example.com/`. */
  properties(accessToken: string): Promise<readonly Property[]>;
  /** One page of Search Analytics rows by date, query and page, in Google's order (most clicks first). */
  rows(accessToken: string, property: string, request: RowsRequest): Promise<readonly SearchRow[]>;
}

export interface Grant {
  readonly refreshToken: string;
  readonly email: string;
}

export interface Property {
  readonly url: string;
  readonly permission: "siteOwner" | "siteFullUser" | "siteRestrictedUser";
}

export interface RowsRequest {
  /** YYYY-MM-DD, inclusive, in Google's day (Pacific time). */
  readonly from: string;
  readonly to: string;
  readonly startRow: number;
}

export interface SearchRow {
  readonly day: string;
  readonly query: string;
  readonly page: string;
  readonly clicks: number;
  readonly impressions: number;
  readonly position: number;
}

/** The most Search Analytics returns per call; a shorter page is the last. */
export const ROWS_PER_PAGE = 25_000;

export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

/** Google refused the stored grant: revoked, expired, or the account lost access. */
export class GrantRevoked extends Error {}

export interface GoogleClient {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  readonly fetch?: typeof fetch | undefined;
}

export function searchConsoleApi(client: GoogleClient): SearchConsoleApi {
  const doFetch = client.fetch ?? fetch;
  const token = async (params: Record<string, string>): Promise<{ readonly access_token: string; readonly refresh_token?: string; readonly id_token?: string }> => {
    const response = await doFetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, ...params }),
    });
    if (response.status === 400 || response.status === 401) {
      const body = (await response.json().catch(() => ({}))) as { readonly error?: string };
      if (body.error === "invalid_grant") throw new GrantRevoked("Google refused the grant");
      throw new Error(`Google token endpoint answered ${response.status}: ${body.error ?? ""}`);
    }
    if (!response.ok) throw new Error(`Google token endpoint answered ${response.status}`);
    return response.json() as Promise<{ readonly access_token: string; readonly refresh_token?: string; readonly id_token?: string }>;
  };
  const api = async <T>(accessToken: string, url: string, init: RequestInit = {}): Promise<T> => {
    const response = await doFetch(url, { ...init, headers: { ...init.headers, authorization: `Bearer ${accessToken}` } });
    if (response.status === 401 || response.status === 403) throw new GrantRevoked(`Search Console answered ${response.status}`);
    if (!response.ok) throw new Error(`Search Console answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
    return response.json() as Promise<T>;
  };
  return {
    authorizationUrl: (state) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: client.clientId,
        redirect_uri: client.redirectUri,
        response_type: "code",
        scope: `openid email ${SEARCH_CONSOLE_SCOPE}`,
        access_type: "offline",
        // A refresh token comes only with a consent screen, and a reconnect needs a new one.
        prompt: "consent select_account",
        include_granted_scopes: "true",
        state,
      })}`,
    exchange: async (code) => {
      const granted = await token({ grant_type: "authorization_code", code, redirect_uri: client.redirectUri });
      if (!granted.refresh_token) throw new Error("Google returned no refresh token");
      return { refreshToken: granted.refresh_token, email: emailOf(granted.id_token) };
    },
    accessToken: async (refreshToken) => (await token({ grant_type: "refresh_token", refresh_token: refreshToken })).access_token,
    revoke: async (refreshToken) => {
      await doFetch(`https://oauth2.googleapis.com/revoke?${new URLSearchParams({ token: refreshToken })}`, { method: "POST" });
    },
    properties: async (accessToken) => {
      const body = await api<{ readonly siteEntry?: readonly { readonly siteUrl: string; readonly permissionLevel: string }[] }>(accessToken, "https://www.googleapis.com/webmasters/v3/sites");
      return (body.siteEntry ?? [])
        .filter((entry): entry is { siteUrl: string; permissionLevel: Property["permission"] } => ["siteOwner", "siteFullUser", "siteRestrictedUser"].includes(entry.permissionLevel))
        .map((entry) => ({ url: entry.siteUrl, permission: entry.permissionLevel }));
    },
    rows: async (accessToken, property, request) => {
      const body = await api<{ readonly rows?: readonly { readonly keys: readonly [string, string, string]; readonly clicks: number; readonly impressions: number; readonly position: number }[] }>(
        accessToken,
        `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            startDate: request.from,
            endDate: request.to,
            dimensions: ["date", "query", "page"],
            type: "web",
            dataState: "all",
            rowLimit: ROWS_PER_PAGE,
            startRow: request.startRow,
          }),
        },
      );
      return (body.rows ?? []).map((row) => ({ day: row.keys[0], query: row.keys[1], page: row.keys[2], clicks: row.clicks, impressions: row.impressions, position: row.position }));
    },
  };
}

function emailOf(idToken: string | undefined): string {
  const payload = idToken?.split(".")[1];
  if (!payload) return "";
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { readonly email?: unknown };
    return typeof claims.email === "string" ? claims.email : "";
  } catch {
    return "";
  }
}
