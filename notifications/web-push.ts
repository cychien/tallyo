/**
 * Web Push from the Durable Object on WebCrypto alone: a VAPID-signed request (RFC 8292) carrying a
 * payload encrypted for the subscription with aes128gcm (RFC 8291).
 */

export interface PushTarget {
  readonly endpoint: string;
  /** The subscription's P-256 public key, base64url (65 bytes uncompressed). */
  readonly p256dh: string;
  /** The subscription's auth secret, base64url (16 bytes). */
  readonly auth: string;
}

export interface VapidKeys {
  /** base64url of the 65-byte uncompressed P-256 public key. */
  readonly publicKey: string;
  /** base64url of the 32-byte private scalar. */
  readonly privateKey: string;
  /** `mailto:` or an https URL the push service can reach the sender at. */
  readonly subject: string;
}

export interface PushOptions {
  /** Seconds the push service keeps an undelivered message. */
  readonly ttl: number;
  /** A pending message with the same topic is replaced instead of queued; at most 32 base64url characters. */
  readonly topic?: string | undefined;
  readonly urgency?: "normal" | "high" | undefined;
}

export type PushOutcome = "sent" | "gone" | "failed";

type Bytes = Uint8Array<ArrayBuffer>;

const RECORD_SIZE = 4096;
const encoder = new TextEncoder();

export async function sendPush(target: PushTarget, payload: string, vapid: VapidKeys, options: PushOptions, fetcher: typeof fetch = fetch): Promise<PushOutcome> {
  const body = await encryptPayload(encoder.encode(payload), target);
  const audience = new URL(target.endpoint).origin;
  const jwt = await vapidToken(vapid, audience, Math.floor(Date.now() / 1000) + 12 * 3600);
  const response = await fetcher(target.endpoint, {
    method: "POST",
    headers: {
      authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      ttl: String(options.ttl),
      urgency: options.urgency ?? "normal",
      ...(options.topic ? { topic: options.topic } : {}),
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404 || response.status === 410) return "gone";
  return response.ok ? "sent" : "failed";
}

/** The JWT a push service checks against the subscription's application server key. */
export async function vapidToken(vapid: VapidKeys, audience: string, expiresAt: number): Promise<string> {
  const header = base64url(encoder.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = base64url(encoder.encode(JSON.stringify({ aud: audience, exp: expiresAt, sub: vapid.subject })));
  const key = await crypto.subtle.importKey("jwk", privateJwk(vapid.publicKey, vapid.privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, encoder.encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64url(new Uint8Array(signature))}`;
}

/** The fixed parts of an encryption, for the RFC's test vector; random otherwise. */
export interface EncryptionSeed {
  readonly salt: Bytes;
  readonly serverPublicKey: string;
  readonly serverPrivateKey: string;
}

export async function encryptPayload(plaintext: Bytes, target: Pick<PushTarget, "p256dh" | "auth">, seed?: EncryptionSeed): Promise<Bytes> {
  const clientPublic = fromBase64url(target.p256dh);
  const authSecret = fromBase64url(target.auth);
  const salt = seed?.salt ?? crypto.getRandomValues(new Uint8Array(16));

  const server = seed
    ? {
        publicKey: fromBase64url(seed.serverPublicKey),
        privateKey: await crypto.subtle.importKey("jwk", privateJwk(seed.serverPublicKey, seed.serverPrivateKey, "ECDH"), { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]),
      }
    : await ephemeralKeys();
  const clientKey = await crypto.subtle.importKey("raw", clientPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: clientKey }, server.privateKey, 256));

  const keyInfo = concat(encoder.encode("WebPush: info\0"), clientPublic, server.publicKey);
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);
  const contentKey = await hkdf(salt, ikm, encoder.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, encoder.encode("Content-Encoding: nonce\0"), 12);

  const padded = concat(plaintext, new Uint8Array([2]));
  const aesKey = await crypto.subtle.importKey("raw", contentKey, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aesKey, padded));

  const header = new Uint8Array(16 + 4 + 1 + server.publicKey.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = server.publicKey.length;
  header.set(server.publicKey, 21);
  return concat(header, ciphertext);
}

async function ephemeralKeys(): Promise<{ readonly publicKey: Bytes; readonly privateKey: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  return { publicKey: new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)), privateKey: pair.privateKey };
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

function privateJwk(publicKey: string, privateKey: string, use: "ECDSA" | "ECDH" = "ECDSA"): JsonWebKey {
  const raw = fromBase64url(publicKey);
  if (raw.length !== 65 || raw[0] !== 4) throw new Error("A VAPID public key is 65 bytes, uncompressed");
  return {
    kty: "EC",
    crv: "P-256",
    x: base64url(raw.slice(1, 33)),
    y: base64url(raw.slice(33, 65)),
    d: privateKey,
    ...(use === "ECDH" ? {} : { ext: true }),
  };
}

function concat(...parts: readonly Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function base64url(bytes: Bytes): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64url(value: string): Bytes {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** A fresh VAPID key pair, base64url, for `scripts/vapid.ts`. */
export async function generateVapidKeys(): Promise<{ readonly publicKey: string; readonly privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return { publicKey: base64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), privateKey: jwk.d! };
}
