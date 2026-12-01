import { cloudflareApi, listTagged } from "../costs/cloudflare.js";

/**
 * `pnpm cf:tags`: tags every Tallyo resource in the shared Cloudflare account with `service=tallyo`
 * and its `environment`, so `pnpm costs` finds them by tag. Run after deploys; idempotent.
 *
 *   CLOUDFLARE_API_TOKEN (Tag Read and Write), CLOUDFLARE_ACCOUNT_ID
 */
const token = process.env.CLOUDFLARE_API_TOKEN;
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !accountId) throw new Error("Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID");

const ZONES = ["gettallyo.com", "tallyo.link"];
const isTallyo = (name: string) => name === "app-tallyo" || name.startsWith("app-tallyo-") || name.startsWith("tallyo-");
const environmentOf = (name: string) => (name.endsWith("-staging") ? "staging" : "production");

type Target = { scope: string; type: string; id: string; name: string };

const api = cloudflareApi(token);
const account = `accounts/${accountId}`;

const [workers, namespaces, kv, queues, zones] = await Promise.all([
  api.get<{ id: string }[]>(`${account}/workers/scripts`),
  api.list<{ id: string; script: string; name: string }>(`${account}/workers/durable_objects/namespaces`),
  api.list<{ id: string; title: string }>(`${account}/storage/kv/namespaces`),
  api.list<{ queue_id: string; queue_name: string }>(`${account}/queues`),
  api.list<{ id: string; name: string }>("zones"),
]);
const tallyoZones = zones.filter((zone) => ZONES.includes(zone.name));
const hostnames = await Promise.all(
  tallyoZones.map(async (zone) =>
    (await api.list<{ id: string; hostname: string }>(`zones/${zone.id}/custom_hostnames`)).map(
      (host): Target => ({ scope: `zones/${zone.id}`, type: "custom_hostname", id: host.id, name: host.hostname }),
    ),
  ),
);

const targets: Target[] = [
  ...workers.filter((w) => isTallyo(w.id)).map((w) => ({ scope: account, type: "worker", id: w.id, name: w.id })),
  ...namespaces.filter((n) => isTallyo(n.script)).map((n) => ({ scope: account, type: "durable_object_namespace", id: n.id, name: n.name })),
  ...kv.filter((n) => isTallyo(n.title)).map((n) => ({ scope: account, type: "kv_namespace", id: n.id, name: n.title })),
  ...queues.filter((q) => isTallyo(q.queue_name)).map((q) => ({ scope: account, type: "queue", id: q.queue_id, name: q.queue_name })),
  ...tallyoZones.map((z) => ({ scope: `zones/${z.id}`, type: "zone", id: z.id, name: z.name })),
  ...hostnames.flat(),
];

const existing = new Map((await listTagged(api, accountId)).map((r) => [`${r.type}:${r.id}`, r.tags]));

let changed = 0;
for (const target of targets) {
  const current = existing.get(`${target.type}:${target.id}`) ?? {};
  const environment = target.type === "custom_hostname" || target.type === "zone" ? "production" : environmentOf(target.name);
  const tags = { ...current, service: "tallyo", environment };
  const same = Object.keys(tags).length === Object.keys(current).length && Object.entries(tags).every(([k, v]) => current[k] === v);
  if (same) continue;
  // PUT replaces the resource's whole tag set, so the merge above keeps tags set elsewhere.
  await api.put(`${target.scope}/tags`, { resource_type: target.type, resource_id: target.id, tags });
  console.log(`tagged ${target.type} ${target.name} (${environment})`);
  changed++;
}
console.log(`${targets.length} Tallyo resources, ${changed} retagged`);
