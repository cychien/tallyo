import { type CostLine, isoDate, type Period, untilDate } from "./period.js";
import { HOURS_PER_MONTH, NEON } from "./pricing.js";

const API = "https://console.neon.tech/api/v2";
const METRICS = [
  "compute_unit_seconds",
  "root_branch_bytes_month",
  "child_branch_bytes_month",
  "instant_restore_bytes_month",
  "public_network_transfer_bytes",
  "extra_branches_month",
] as const;
type Metric = (typeof METRICS)[number];

type Consumption = {
  projects: { project_id: string; periods: { period_plan: string; consumption: { metrics: { metric_name: Metric; value: number }[] }[] }[] }[];
};

/** Neon has no tags: Tallyo's projects are the org's projects named tallyo or tallyo-*. */
export async function neonCosts(apiKey: string, orgId: string, { start, end }: Period): Promise<CostLine[]> {
  const get = async <T>(path: string): Promise<T> => {
    const response = await fetch(`${API}/${path}`, { headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" } });
    if (!response.ok) throw new Error(`Neon GET ${path.split("?")[0]}: ${response.status} ${await response.text()}`);
    return (await response.json()) as T;
  };

  const { projects } = await get<{ projects: { id: string; name: string }[] }>(`projects?org_id=${orgId}&limit=400`);
  const tallyo = projects.filter((p) => p.name === "tallyo" || p.name.startsWith("tallyo-"));
  // Daily buckets accept a period that ends mid-month; monthly ones do not.
  const consumption = await get<Consumption>(
    `consumption_history/v2/projects?org_id=${orgId}&from=${isoDate(start)}T00:00:00Z&to=${untilDate(end)}T00:00:00Z&granularity=daily&metrics=${METRICS.join(",")}&project_ids=${tallyo.map((p) => p.id).join(",")}`,
  );

  return tallyo.map((project) => {
    const totals = Object.fromEntries(METRICS.map((m) => [m, 0])) as Record<Metric, number>;
    const periods = consumption.projects.find((p) => p.project_id === project.id)?.periods ?? [];
    for (const period of periods.filter((p) => p.period_plan !== "free"))
      for (const bucket of period.consumption) for (const { metric_name, value } of bucket.metrics) totals[metric_name] += value;

    const cuHours = totals.compute_unit_seconds / 3600;
    const storageGbMonths = (totals.root_branch_bytes_month + totals.child_branch_bytes_month) / 1e9;
    const transferGb = totals.public_network_transfer_bytes / 1e9;
    // extra_branches_month counts branch-hours beyond the plan's included branches.
    const usd =
      cuHours * NEON.perCuHour +
      storageGbMonths * NEON.perStorageGbMonth +
      (totals.instant_restore_bytes_month / 1e9) * NEON.perRestoreGbMonth +
      Math.max(0, transferGb - NEON.transferIncludedGb) * NEON.perTransferGb +
      (totals.extra_branches_month / HOURS_PER_MONTH) * NEON.perExtraBranchMonth;
    return {
      provider: "Neon",
      item: `Project ${project.name}`,
      usd,
      basis: "list price",
      note: `${cuHours.toFixed(1)} CU-hours, ${(storageGbMonths * 1000).toFixed(0)} MB-months storage, ${transferGb.toFixed(1)} GB out, ${totals.extra_branches_month} extra branch-hours`,
    } satisfies CostLine;
  });
}
