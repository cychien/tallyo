/**
 * Verifies a Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`)
 * over the raw body with WebCrypto HMAC-SHA256 and returns the body. Polar secrets created before
 * 2026-09-08 use Polar's variant (key = UTF-8 bytes of the whsec_ string); both keys are tried.
 * Rejects timestamps more than 5 minutes off. Throws WebhookSignatureError on a bad signature.
 */
export class WebhookSignatureError extends Error {
  override readonly name = "WebhookSignatureError";
}

export async function verifyStandardWebhook(request: Request, secret: string, now: Date = new Date()): Promise<{ readonly id: string; readonly body: string }> {
  const id = request.headers.get("webhook-id");
  const timestamp = request.headers.get("webhook-timestamp");
  const signatures = (request.headers.get("webhook-signature") ?? "")
    .split(" ")
    .map((part) => part.split(",", 2))
    .filter(([version]) => version === "v1")
    .map(([, signature]) => signature ?? "");
  if (!id || !timestamp || signatures.length === 0) throw new WebhookSignatureError("Missing webhook signature headers");
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > 300) throw new WebhookSignatureError("Webhook timestamp too far off");
  const body = await request.text();
  const content = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
  const keys: (Uint8Array<ArrayBuffer> | undefined)[] = [new TextEncoder().encode(secret), ...(secret.startsWith("whsec_") ? [base64Bytes(secret.slice(6))] : [])];
  let valid = false;
  for (const key of keys) {
    if (!key) continue;
    const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const expected = bytesBase64(new Uint8Array(await crypto.subtle.sign("HMAC", hmac, content)));
    if (signatures.some((signature) => constantTimeEqual(signature, expected))) valid = true;
  }
  if (!valid) throw new WebhookSignatureError("Bad webhook signature");
  return { id, body };
}

/** The `webhook-signature` header a sender with `secret` puts on `body`; for tests and local replays. */
export async function signStandardWebhook(secret: string, id: string, timestamp: number, body: string): Promise<string> {
  const key = secret.startsWith("whsec_") ? base64Bytes(secret.slice(6))! : new TextEncoder().encode(secret);
  const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `v1,${bytesBase64(new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode(`${id}.${timestamp}.${body}`))))}`;
}

function base64Bytes(text: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

function bytesBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
