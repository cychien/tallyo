/** Workers KV as the app writes it: the collect Worker's site configs. */
export interface KvBinding {
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/**
 * What the app takes from its host beyond Node: the `EDGE_CONFIG` KV and `waitUntil`. On
 * Cloudflare, and under `parlor dev`, they come from `cloudflare:workers`; the node-server build
 * that previews run (.preview/) has no such module, so its adapters stand in.
 */
export interface WorkerRuntime {
  readonly kind: "cloudflare" | "node";
  edgeConfig(): KvBinding;
  waitUntil(work: Promise<unknown>): void;
}

interface CloudflareWorkers {
  readonly env: { readonly EDGE_CONFIG?: KvBinding | undefined };
  waitUntil(work: Promise<unknown>): void;
}

let loading: Promise<WorkerRuntime> | undefined;

/** Resolved once per process, on first use: workerd allows no I/O while `server.ts` loads. */
export function workerRuntime(): Promise<WorkerRuntime> {
  return (loading ??= loadWorkerRuntime(() => import("cloudflare:workers")));
}

/** Node adapters only when the module does not exist; any other failure is the host's and propagates. */
export async function loadWorkerRuntime(load: () => Promise<CloudflareWorkers>): Promise<WorkerRuntime> {
  let workers: CloudflareWorkers;
  try {
    workers = await load();
  } catch (error) {
    if (moduleAbsent(error)) return nodeRuntime();
    throw error;
  }
  return {
    kind: "cloudflare",
    edgeConfig: () => {
      const found = workers.env.EDGE_CONFIG;
      if (!found) throw new Error("The EDGE_CONFIG KV binding is missing");
      return found;
    },
    waitUntil: (work) => workers.waitUntil(work),
  };
}

/**
 * A long-lived Node process keeps running what it started, so `waitUntil` has nothing to hold.
 * Nothing in a node-server deployment reads the site configs the collect Worker would, so they
 * stay in this process's memory.
 */
export function nodeRuntime(store: Map<string, string> = new Map()): WorkerRuntime {
  const kv: KvBinding = {
    put: async (key, value) => void store.set(key, value),
    delete: async (key) => void store.delete(key),
  };
  return { kind: "node", edgeConfig: () => kv, waitUntil: () => undefined };
}

/** Node refuses the `cloudflare:` scheme; Vite's module runner, which runs the specs, cannot find it. */
function moduleAbsent(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "ERR_UNSUPPORTED_ESM_URL_SCHEME" || code === "ERR_MODULE_NOT_FOUND") return true;
  return error instanceof Error && /cloudflare:workers/.test(error.message) && /(Cannot find|Failed to load|not supported|Only URLs)/i.test(error.message);
}
