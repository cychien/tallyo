/**
 * AES-GCM sealing for credentials kept at rest, keyed off the app secret (`BETTER_AUTH_SECRET`)
 * through HKDF with a purpose string, so each use has its own key and none needs provisioning.
 * Rotating the app secret makes what was sealed unreadable.
 */
export interface Sealer {
  seal(plain: string): Promise<string>;
  /** null when the text was sealed under another key or altered. */
  open(sealed: string): Promise<string | null>;
}

const encoder = new TextEncoder();

export async function hkdfKey(secret: string, info: string, usage: "seal" | "sign"): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  const params = { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: encoder.encode(info) };
  return usage === "seal"
    ? crypto.subtle.deriveKey(params, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    : crypto.subtle.deriveKey(params, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign", "verify"]);
}

export const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const fromBase64url = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));

export function sealer(secret: string, purpose: string): Sealer {
  const key = hkdfKey(secret, purpose, "seal");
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
