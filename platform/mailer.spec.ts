import { describe, expect, test } from "vitest";

import { cloudflareMailer, type SendEmailBinding } from "./mailer.js";

describe("cloudflareMailer", () => {
  test("sends text and HTML from Tallyo at the configured address, resolving the binding once", async () => {
    const sent: unknown[] = [];
    let resolved = 0;
    const binding: SendEmailBinding = {
      send: async (message) => {
        sent.push(message);
        return { messageId: `m${sent.length}` };
      },
    };
    const mailer = cloudflareMailer({
      from: "noreply@gettallyo.com",
      binding: async () => {
        resolved += 1;
        return binding;
      },
    });
    await mailer.send({ to: ["vera@a.test"], subject: "Join A Corp on Tallyo", text: "Accept: https://app.gettallyo.com/invite/abc", html: "<p>Accept</p>" });
    await mailer.send({ to: ["alice@a.test", "bob@a.test"], subject: "Collection stopped", text: "Upgrade to resume.", html: "<p>Upgrade</p>" });
    expect(sent).toEqual([
      { from: { email: "noreply@gettallyo.com", name: "Tallyo" }, to: ["vera@a.test"], subject: "Join A Corp on Tallyo", text: "Accept: https://app.gettallyo.com/invite/abc", html: "<p>Accept</p>" },
      { from: { email: "noreply@gettallyo.com", name: "Tallyo" }, to: ["alice@a.test", "bob@a.test"], subject: "Collection stopped", text: "Upgrade to resume.", html: "<p>Upgrade</p>" },
    ]);
    expect(resolved).toBe(1);
  });

  test("a refusal from Cloudflare reaches the caller", async () => {
    const mailer = cloudflareMailer({
      from: "noreply@gettallyo.com",
      binding: async () => ({
        send: async () => {
          throw Object.assign(new Error("Domain not onboarded"), { code: "E_SENDER_DOMAIN_NOT_AVAILABLE" });
        },
      }),
    });
    await expect(mailer.send({ to: ["vera@a.test"], subject: "s", text: "t", html: "<p>t</p>" })).rejects.toMatchObject({ code: "E_SENDER_DOMAIN_NOT_AVAILABLE" });
  });
});
