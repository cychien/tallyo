import { describe, test } from "vitest";

describe("collect: A1 against A15 at the queue send", () => {
  test.todo("measurement: Queue send p50/p95/p99 from the TPE colo on the deployed collector, and the share of browser requests answered pending; sets SEND_DEADLINE_MS and PENDING_STATUS");
  test.todo("A1 POST /e answers within 100 ms p95 from Taiwan with a warm site config");
  test.todo("a send confirmed before the deadline answers 204; a send failed before it answers 503 and the script resends the same event ids");
  test.todo("A15 events the collector answered 204 for all land exactly once through a ClickHouse outage of several minutes, including a script resend of a 503 payload");
  test.todo("A17/A18 a screened-out request answers 204, enqueues nothing, and the IP never reaches the envelope");
});
