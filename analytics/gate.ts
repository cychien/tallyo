/**
 * At most `limit` tasks at once, the rest waiting in arrival order. The analytics ClickHouse user
 * may run only `max_concurrent_queries_for_user` queries (8, clickhouse/migrations/0005), shared by
 * every dashboard, report list and agent; a page that opens a dozen reports would otherwise see
 * TOO_MANY_SIMULTANEOUS_QUERIES instead of waiting its turn.
 */
export interface Gate {
  run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T>;
}

export function createGate(limit: number): Gate {
  let running = 0;
  const waiting: (() => void)[] = [];
  return {
    async run(task, signal) {
      signal?.throwIfAborted();
      if (running < limit) running += 1;
      else await queue(waiting, signal);
      try {
        return await task();
      } finally {
        // A finished task hands its slot straight to the next in line, so no newcomer can slip in between.
        const next = waiting.shift();
        if (next) next();
        else running -= 1;
      }
    },
  };
}

function queue(waiting: (() => void)[], signal: AbortSignal | undefined): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const start = () => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    };
    const cancel = () => {
      const index = waiting.indexOf(start);
      if (index !== -1) waiting.splice(index, 1);
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    waiting.push(start);
  });
}
