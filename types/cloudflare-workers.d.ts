/**
 * The bindings the Tallyo app's Worker and Durable Object get, as `parlor.config.ts` declares
 * them under `deploy.cloudflare.wrangler`. Hand-written to the subset the app uses, because the
 * app compiles with Node and DOM types, not workerd's; the Workers in `workers/` use their own.
 */
declare module "cloudflare:workers" {
  interface KVNamespace {
    get(key: string, options: { type: "json"; cacheTtl?: number }): Promise<unknown>;
    put(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
  }
  export const env: {
    readonly EDGE_CONFIG: KVNamespace;
  };
  export function waitUntil(promise: Promise<unknown>): void;
}
