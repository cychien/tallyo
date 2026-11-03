import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import type { TestProject } from "vitest/node";

/**
 * One throwaway ClickHouse server per test run, unless CLICKHOUSE_TEST_URL names one. Specs get
 * their own database each (test/clickhouse.ts), so they run in parallel against it.
 */
declare module "vitest" {
  export interface ProvidedContext {
    clickhouseUrl: string;
  }
}

const ROOT = resolve(import.meta.dirname, "..");

function binary(): string {
  const candidates = [process.env.CLICKHOUSE_BIN, join(ROOT, ".local/ch/bin/clickhouse")].filter(
    (path): path is string => path !== undefined && existsSync(path),
  );
  if (candidates[0]) return candidates[0];
  return "clickhouse";
}

async function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => (typeof address === "object" && address ? done(address.port) : fail(new Error("no port"))));
    });
  });
}

let child: ChildProcess | undefined;
let dir: string | undefined;

export async function setup(project: TestProject): Promise<void> {
  const existing = process.env.CLICKHOUSE_TEST_URL;
  if (existing) {
    project.provide("clickhouseUrl", existing);
    return;
  }
  dir = mkdtempSync(join(tmpdir(), "tallyo-ch-"));
  const [http, tcp] = [await freePort(), await freePort()];
  writeFileSync(
    join(dir, "config.xml"),
    `<clickhouse>
  <logger><level>error</level><console>1</console></logger>
  <http_port>${http}</http_port><tcp_port>${tcp}</tcp_port><listen_host>127.0.0.1</listen_host>
  <path>${dir}/data/</path><tmp_path>${dir}/tmp/</tmp_path><user_files_path>${dir}/files/</user_files_path>
  <users><default><password></password><access_management>1</access_management><named_collection_control>1</named_collection_control>
    <show_named_collections>1</show_named_collections><show_named_collections_secrets>1</show_named_collections_secrets>
    <networks><ip>::/0</ip></networks><profile>default</profile><quota>default</quota></default></users>
  <profiles><default/></profiles><quotas><default/></quotas>
  <user_directories><users_xml><path>config.xml</path></users_xml><local_directory><path>${dir}/access/</path></local_directory></user_directories>
  <mark_cache_size>268435456</mark_cache_size>
  <timezone>UTC</timezone>
</clickhouse>`,
  );
  // No watchdog fork, and a process group of its own, so teardown stops every process it started.
  child = spawn(binary(), ["server", `--config-file=${join(dir, "config.xml")}`], {
    cwd: dir,
    stdio: "ignore",
    detached: true,
    env: { ...process.env, CLICKHOUSE_WATCHDOG_ENABLE: "0" },
  });
  const url = `http://127.0.0.1:${http}`;
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${url}/ping`)).ok) break;
    } catch {
      if (attempt > 300) throw new Error(`ClickHouse did not start (${binary()}); set CLICKHOUSE_BIN or CLICKHOUSE_TEST_URL`);
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  project.provide("clickhouseUrl", url);
}

export async function teardown(): Promise<void> {
  if (child?.pid) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  if (dir) rmSync(dir, { recursive: true, force: true });
}
