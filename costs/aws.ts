import { AwsClient } from "aws4fetch";

import { type CostLine, isoDate, type Period, untilDate } from "./period.js";

export type AwsCredentials = { readonly accessKeyId: string; readonly secretAccessKey: string; readonly sessionToken?: string };

type CostAndUsage = { ResultsByTime: { Groups: { Keys: [string]; Metrics: { UnblendedCost: { Amount: string } } }[] }[] };

/**
 * The AWS account holds only Tallyo, so its whole bill is Tallyo's, read from Cost Explorer
 * ($0.01 a call) per service. The credentials need only `ce:GetCostAndUsage`.
 */
export async function awsCosts(credentials: AwsCredentials, range: Period): Promise<CostLine[]> {
  const client = new AwsClient({ ...credentials, service: "ce", region: "us-east-1" });
  const response = await client.fetch("https://ce.us-east-1.amazonaws.com/", {
    method: "POST",
    headers: { "Content-Type": "application/x-amz-json-1.1", "X-Amz-Target": "AWSInsightsIndexService.GetCostAndUsage" },
    body: JSON.stringify({
      TimePeriod: { Start: isoDate(range.start), End: untilDate(range.end) },
      Granularity: "MONTHLY",
      Metrics: ["UnblendedCost"],
      GroupBy: [{ Type: "DIMENSION", Key: "SERVICE" }],
    }),
  });
  if (!response.ok) throw new Error(`AWS Cost Explorer: ${response.status} ${await response.text()}`);
  const result = (await response.json()) as CostAndUsage;
  return result.ResultsByTime.flatMap((r) => r.Groups)
    .map((g) => ({ provider: "AWS", item: g.Keys[0], usd: Number(g.Metrics.UnblendedCost.Amount), basis: "invoice" as const }))
    .filter((line) => line.usd >= 0.005);
}
