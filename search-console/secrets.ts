import { base64url, fromBase64url, hkdfKey, type Sealer, sealer as sealerFor } from "../platform/sealer.js";

export type { Sealer };

/**
 * The integration's two secrets, both keyed off the app secret (`BETTER_AUTH_SECRET`) through HKDF
 * so no new secret has to be provisioned: stored refresh tokens are sealed with AES-GCM, and the
 * OAuth `state` is signed with HMAC so the callback acts only on a grant an admin started. Rotating
 * the app secret makes stored tokens unreadable; those sites ask to be connected again.
 */
export interface StateSigner {
  sign(state: ConnectState): Promise<string>;
  /** null when the signature, the shape or the expiry does not hold. */
  verify(token: string, now: Date): Promise<ConnectState | null>;
}

export interface ConnectState {
  readonly siteId: string;
  readonly scope: string;
  readonly userId: string;
  /** An app path to land on afterwards. */
  readonly returnTo: string;
  /** Unix ms. */
  readonly expires: number;
}

export const CONNECT_STATE_TTL_MS = 15 * 60_000;

const encoder = new TextEncoder();

export function sealer(secret: string): Sealer {
  return sealerFor(secret, "tallyo/search-console/refresh-token");
}

export function stateSigner(secret: string): StateSigner {
  const key = hkdfKey(secret, "tallyo/search-console/state", "sign");
  return {
    sign: async (state) => {
      const body = base64url(encoder.encode(JSON.stringify(state)));
      const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await key, encoder.encode(body)));
      return `${body}.${base64url(signature)}`;
    },
    verify: async (token, now) => {
      const [body, signature] = token.split(".");
      if (!body || !signature) return null;
      try {
        if (!(await crypto.subtle.verify("HMAC", await key, fromBase64url(signature), encoder.encode(body)))) return null;
        const state = JSON.parse(new TextDecoder().decode(fromBase64url(body))) as Partial<ConnectState>;
        const valid =
          typeof state.siteId === "string" &&
          typeof state.scope === "string" &&
          typeof state.userId === "string" &&
          typeof state.returnTo === "string" &&
          typeof state.expires === "number";
        return valid && state.expires! > now.getTime() ? (state as ConnectState) : null;
      } catch {
        return null;
      }
    },
  };
}
