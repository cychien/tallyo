import { describe, expect, test } from "vitest";

import { cloudflareHostnames, HostnameRefused, HostnamesUnavailable, stateOf, txtRecords } from "./hostnames.js";

/** The Cloudflare custom hostnames client against recorded API answers: what each call sends, and how Cloudflare's states read in Tallyo's terms. */
const ZONE = "zone123";
const HOSTNAME = {
  id: "ch_1",
  hostname: "go.brand.com",
  status: "pending",
  ownership_verification: { type: "txt", name: "_cf-custom-hostname.go.brand.com", value: "5cc07c04" },
  ssl: { status: "pending_validation" },
};

function recorder(answers: readonly (readonly [number, unknown])[]) {
  const calls: { method: string; url: string; body: unknown; auth: string | null }[] = [];
  let next = 0;
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", url, body: init.body ? JSON.parse(String(init.body)) : undefined, auth: new Headers(init.headers).get("authorization") });
    const [status, body] = answers[next++]!;
    return Response.json(body, { status });
  }) as typeof fetch;
  return { calls, client: cloudflareHostnames({ token: "tok", zoneId: ZONE }, fetcher) };
}

describe("Cloudflare custom hostnames", () => {
  test("creating asks for HTTP validation and reads back the ownership TXT record", async () => {
    const { calls, client } = recorder([[200, { success: true, result: HOSTNAME }]]);
    expect(await client.create("go.brand.com")).toEqual({
      id: "ch_1",
      status: "pending",
      problem: null,
      ownership: { name: "_cf-custom-hostname.go.brand.com", value: "5cc07c04" },
    });
    expect(calls).toEqual([
      {
        method: "POST",
        url: `https://api.cloudflare.com/client/v4/zones/${ZONE}/custom_hostnames`,
        body: { hostname: "go.brand.com", ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } },
        auth: "Bearer tok",
      },
    ]);
  });

  test("a hostname the zone already has is found and reused rather than refused", async () => {
    const { calls, client } = recorder([
      [409, { success: false, errors: [{ code: 1406, message: "Duplicate custom hostname found." }] }],
      [200, { success: true, result: [HOSTNAME] }],
    ]);
    expect((await client.create("go.brand.com")).id).toBe("ch_1");
    expect(calls[1]).toMatchObject({ method: "GET", url: `https://api.cloudflare.com/client/v4/zones/${ZONE}/custom_hostnames?hostname=go.brand.com` });
  });

  test("a hostname Cloudflare rejects is refused with its words; an auth, server or zone setup failure is an error", async () => {
    await expect(recorder([[400, { success: false, errors: [{ code: 1411, message: "Hostname is a reserved domain." }] }]]).client.create("x.com")).rejects.toEqual(
      new HostnameRefused("Hostname is a reserved domain."),
    );
    await expect(recorder([[403, { success: false, errors: [{ code: 10000, message: "Authentication error" }] }]]).client.create("x.com")).rejects.not.toBeInstanceOf(HostnameRefused);
    await expect(recorder([[500, { success: false }]]).client.create("x.com")).rejects.toThrow("answered 500");
    await expect(
      recorder([[400, { success: false, errors: [{ message: "You must set up the Fallback Origin before adding a new Custom Hostname." }] }]]).client.create("x.com"),
    ).rejects.toBeInstanceOf(HostnamesUnavailable);
  });

  test("a hostname gone from the zone reads as null, and deleting one that is gone succeeds", async () => {
    expect(await recorder([[404, { success: false, errors: [{ code: 1436, message: "not found" }] }]]).client.get("ch_1")).toBeNull();
    await expect(recorder([[404, { success: false }]]).client.delete("ch_1")).resolves.toBeUndefined();
    const { calls, client } = recorder([[200, { success: true, result: { id: "ch_1" } }]]);
    await client.delete("ch_1");
    expect(calls[0]).toMatchObject({ method: "DELETE", url: `https://api.cloudflare.com/client/v4/zones/${ZONE}/custom_hostnames/ch_1` });
  });

  test("active needs both the hostname and its certificate; moved, blocked and timed-out states read as such", () => {
    expect(stateOf({ id: "a", status: "active", ssl: { status: "active" } }).status).toBe("active");
    expect(stateOf({ id: "a", status: "active", ssl: { status: "pending_validation" } }).status).toBe("pending");
    expect(stateOf({ id: "a", status: "moved", ssl: { status: "active" } }).status).toBe("moved");
    expect(stateOf({ id: "a", status: "blocked" }).status).toBe("failed");
    expect(stateOf({ id: "a", status: "pending", ssl: { status: "validation_timed_out" } }).status).toBe("failed");
    expect(
      stateOf({ id: "a", status: "pending", verification_errors: ["custom hostname does not CNAME to this zone."], ssl: { status: "pending_validation", validation_errors: [{ message: "CAA record prevents issuance" }] } }).problem,
    ).toBe("custom hostname does not CNAME to this zone.");
    expect(stateOf({ id: "a", status: "pending", ssl: { status: "pending_validation", validation_errors: [{ message: "CAA record prevents issuance" }] } }).problem).toBe("CAA record prevents issuance");
  });

  test("ownership is the registration's TXT value in public DNS, read over DNS over HTTPS", async () => {
    const urls: string[] = [];
    const dns = (answer: unknown) =>
      (async (url: string, init: RequestInit) => {
        urls.push(url);
        expect(new Headers(init.headers).get("accept")).toBe("application/dns-json");
        return Response.json(answer);
      }) as typeof fetch;
    const ownership = { name: "_cf-custom-hostname.go.brand.com", value: "5cc07c04" };
    const records = { Status: 0, Answer: [{ type: 5, data: "cname.tallyo.link." }, { type: 16, data: '"5cc07c04"' }, { type: 16, data: '"v=spf1 " "-all"' }] };
    expect(await txtRecords(ownership.name, dns(records))).toEqual(["5cc07c04", "v=spf1 -all"]);
    expect(urls[0]).toBe("https://cloudflare-dns.com/dns-query?name=_cf-custom-hostname.go.brand.com&type=TXT");
    expect(await cloudflareHostnames({ token: "tok", zoneId: ZONE }, dns(records)).ownershipVisible(ownership)).toBe(true);
    expect(await cloudflareHostnames({ token: "tok", zoneId: ZONE }, dns({ Status: 0, Answer: [{ type: 16, data: '"someone-else"' }] })).ownershipVisible(ownership)).toBe(false);
    expect(await cloudflareHostnames({ token: "tok", zoneId: ZONE }, dns({ Status: 3 })).ownershipVisible(ownership)).toBe(false);
    await expect(txtRecords(ownership.name, dns({ Status: 2 }))).rejects.toThrow("status 2");
  });
});
