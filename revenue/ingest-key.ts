import { hkdfKey } from "../platform/sealer.js";
import { sha256Hex } from "../tenancy/index.js";

/**
 * The server key the app sends a site's platform orders with: `sk_<public key>_<secret>`, where the
 * secret is derived from the app secret and the site id, so it is never stored. Its hash joins the
 * site's ingest hashes in the collector's config (edge/), beside the key the site's own owner holds.
 */
export async function revenueIngestSecret(appSecret: string, siteId: string): Promise<string> {
  const key = await hkdfKey(appSecret, "tallyo/revenue/ingest", "sign");
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(siteId)));
  return Array.from(mac, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function revenueIngestKey(appSecret: string, site: { readonly id: string; readonly publicKey: string }): Promise<string> {
  return `sk_${site.publicKey}_${await revenueIngestSecret(appSecret, site.id)}`;
}

export async function revenueIngestHash(appSecret: string, siteId: string): Promise<string> {
  return sha256Hex(await revenueIngestSecret(appSecret, siteId));
}
