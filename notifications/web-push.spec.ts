import { expect, test } from "vitest";

import { base64url, encryptPayload, fromBase64url, generateVapidKeys, sendPush, vapidToken } from "./web-push.js";

// RFC 8291, Appendix A.
const RFC = {
  plaintext: "When I grow up, I want to be a watermelon",
  serverPrivateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  serverPublicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  clientPublicKey: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  authSecret: "BTBZMqHH6r4Tts7J_aSIgg",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

test("encrypts the RFC 8291 example byte for byte", async () => {
  const body = await encryptPayload(
    new TextEncoder().encode(RFC.plaintext),
    { p256dh: RFC.clientPublicKey, auth: RFC.authSecret },
    { salt: fromBase64url(RFC.salt), serverPublicKey: RFC.serverPublicKey, serverPrivateKey: RFC.serverPrivateKey },
  );
  expect(base64url(body)).toBe(RFC.body);
});

test("signs a VAPID token the public key verifies", async () => {
  const keys = await generateVapidKeys();
  const token = await vapidToken({ ...keys, subject: "https://app.gettallyo.com" }, "https://web.push.apple.com", 1_900_000_000);
  const [header, claims, signature] = token.split(".");
  expect(JSON.parse(new TextDecoder().decode(fromBase64url(claims!)))).toEqual({ aud: "https://web.push.apple.com", exp: 1_900_000_000, sub: "https://app.gettallyo.com" });
  const key = await crypto.subtle.importKey("raw", fromBase64url(keys.publicKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromBase64url(signature!), new TextEncoder().encode(`${header}.${claims}`));
  expect(valid).toBe(true);
});

test("a subscription the push service no longer knows is gone", async () => {
  const keys = await generateVapidKeys();
  const client = await generateVapidKeys();
  const calls: Request[] = [];
  const outcome = await sendPush(
    { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: client.publicKey, auth: base64url(crypto.getRandomValues(new Uint8Array(16))) },
    "{}",
    { ...keys, subject: "https://app.gettallyo.com" },
    { ttl: 60, topic: "order-site1" },
    async (input, init) => {
      calls.push(new Request(input, init));
      return new Response(null, { status: 410 });
    },
  );
  expect(outcome).toBe("gone");
  expect(calls[0]!.headers.get("topic")).toBe("order-site1");
  expect(calls[0]!.headers.get("authorization")).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/);
});
