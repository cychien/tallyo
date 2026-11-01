/**
 * The workerd APIs the two Workers use, declared by hand to the subset they touch so this repo
 * typechecks offline. When the Workers are built for real, replace this file with the output of
 * `wrangler types`, which is generated from each wrangler.jsonc and covers the same names.
 */

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ScheduledController {
  readonly cron: string;
  readonly scheduledTime: number;
}

interface KVNamespace {
  get(key: string, options: { type: "json"; cacheTtl?: number }): Promise<unknown>;
}

interface QueueSendOptions {
  contentType?: "json" | "v8";
  delaySeconds?: number;
}

interface Queue<Body> {
  send(body: Body, options?: QueueSendOptions): Promise<void>;
}

interface QueueRetryOptions {
  delaySeconds?: number;
}

interface Message<Body> {
  readonly id: string;
  readonly timestamp: Date;
  readonly body: Body;
  readonly attempts: number;
  ack(): void;
  retry(options?: QueueRetryOptions): void;
}

interface MessageBatch<Body> {
  readonly queue: string;
  readonly messages: readonly Message<Body>[];
  ackAll(): void;
  retryAll(options?: QueueRetryOptions): void;
}

interface IncomingRequestCfProperties {
  readonly asn?: number;
  readonly country?: string;
  readonly regionCode?: string;
  readonly city?: string;
  readonly colo?: string;
}

interface Request {
  readonly cf?: IncomingRequestCfProperties;
}
