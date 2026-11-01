import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    include: ["**/*.spec.ts"],
    exclude: ["node_modules/**", ".parlor/**", "parlor-additions/**", ".local/**"],
    globalSetup: ["test/clickhouse-global.ts"],
    testTimeout: 30_000,
  },
});
