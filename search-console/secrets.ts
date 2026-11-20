/**
 * The integration's two secrets, both keyed off the app secret (`BETTER_AUTH_SECRET`) through HKDF
 * so no new secret has to be provisioned: stored refresh tokens are sealed with AES-GCM, and the
 * OAuth `state` is signed with HMAC so the callback acts only on a grant an admin started. Rotating
 * the app secret makes stored tokens unreadable; those sites ask to be connected again.
 */
export interface Sealer {
  seal(plain: string): Promise<string>;
  /** null when the text was sealed under another key or altered. */
  open(sealed: string): Promise<string | null>;
}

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

async function derive(secret: string, info: string, usage: "seal" | "sign"): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: encoder.encode(info) };
  return usage === "seal"
    ? crypto.subtle.deriveKey(params, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    : crypto.subtle.deriveKey(params, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]);
}

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromBase64url = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

export function sealer(secret: string): Sealer {
  const key = derive(secret, "tallyo/search-console/refresh-token", "seal");
  return {
    seal: async (plain) => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key, encoder.encode(plain)));
      return `${base64url(iv)}.${base64url(cipher)}`;
    },
    open: async (sealed) => {
      const [iv, cipher] = sealed.split(".");
      if (!iv || !cipher) return null;
      try {
        return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64url(iv) }, await key, fromBase64url(cipher)));
      } catch {
        return null;
      }
    },
  };
}

export function stateSigner(secret: string): StateSigner {
  const key = derive(secret, "tallyo/search-console/state", "sign");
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
