import { notifyManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/**
 * A setting someone may flip several times in a row, such as a pin. The newest choice shows at
 * once and overrides what the server last said; writes wait for a pause and send only the latest
 * choice, one at a time, so nothing in between reaches the server or flickers back on screen.
 */
const SETTLE_MS = 400;

let intents: ReadonlyMap<string, unknown> = new Map();
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const writing = new Set<string>();

function setIntents(update: (next: Map<string, unknown>) => void) {
  const next = new Map(intents);
  update(next);
  intents = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Every pending choice by key; read one with `intents.get(key) ?? value from the server`. */
export function useIntents(): ReadonlyMap<string, unknown> {
  return useSyncExternalStore(subscribe, () => intents);
}

export function useIntent<T>(key: string): T | undefined {
  return useIntents().get(key) as T | undefined;
}

/**
 * Shows `value` for `key` now and writes it once the clicking stops. `write` gets the latest
 * choice and should skip the call when the server already holds it; `onError` restores the truth.
 */
export function chooseLatest<T>(key: string, value: T, write: (value: T) => Promise<unknown>, onError: (error: unknown) => void): void {
  setIntents((next) => next.set(key, value));
  clearTimeout(timers.get(key));
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      void flush(key, write, onError);
    }, SETTLE_MS),
  );
}

async function flush<T>(key: string, write: (value: T) => Promise<unknown>, onError: (error: unknown) => void): Promise<void> {
  if (writing.has(key)) return;
  writing.add(key);
  try {
    for (;;) {
      const value = intents.get(key) as T;
      await write(value);
      if (timers.has(key) || intents.get(key) === value) break;
    }
  } catch (error) {
    onError(error);
  } finally {
    writing.delete(key);
    // After the queries hear of the write, so the screen never shows the old answer in between.
    const settled = intents.get(key);
    notifyManager.schedule(() => {
      if (!timers.has(key) && !writing.has(key) && intents.get(key) === settled) setIntents((next) => next.delete(key));
    });
  }
}
