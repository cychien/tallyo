import { describe, expect, test } from "vitest";

import { createClickHouseHttp, readOnlyClickHouse } from "./http.js";

describe("a read-only ClickHouse client", () => {
  const sent: string[] = [];
  const http = createClickHouseHttp({
    url: "http://clickhouse.test",
    user: "tallyo_control",
    password: "",
    fetch: async (_url, init) => {
      sent.push(String(init?.body));
      return new Response('{"n":"1"}\n');
    },
  });
  const client = readOnlyClickHouse(http, () => new Error("reads production"));

  test("reads through the wrapped client", async () => {
    await expect(client.select("SELECT 1 AS n", new Map())).resolves.toEqual([{ n: "1" }]);
  });

  test("refuses inserts and commands without sending them", async () => {
    sent.length = 0;
    await expect(client.insert("site_policies", [{ site_id: 1 }])).rejects.toThrow("reads production");
    await expect(client.command("TRUNCATE TABLE site_policies")).rejects.toThrow("reads production");
    expect(sent).toEqual([]);
  });
});
