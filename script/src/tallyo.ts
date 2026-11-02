import { hashEmail } from "../../ingest/email.js";
import { nextSession } from "../../ingest/session.js";
import { CURRENCIES, EMAIL_PROPERTY, IDENTIFY_EVENT, PAGEVIEW_EVENT } from "../../ingest/vocabulary.js";
import type { BrowserEvent } from "../../ingest/wire.js";
import type { Properties, Tallyo } from "./api.js";
import { pageTags, watchNavigation } from "./page.js";
import { createStore, distinctIdOf, fresh, type StateStore } from "./state.js";
import { flushParked, send, type SendOptions, uuidv7 } from "./transport.js";

/**
 * Entry of t.js (bundled with esbuild to an IIFE; imports only the zero-dependency ingest leaves,
 * so no zod reaches the browser). Every event goes through `emit`, which applies the session rules
 * (D11, D51), stamps the session's entry attributes on the event (D35), and turns an `email`
 * property into `email_hash` before anything leaves the browser (D53). Hashing is async, so emits
 * run through one promise chain and keep their order.
 */

interface Config {
  readonly site: string;
  readonly api: string;
  readonly consentRequired: boolean;
  readonly ownHosts: readonly string[];
  readonly auto: boolean;
  /** D43: the site opted into the first-party cookie and reaches the collector through its own origin. */
  readonly cookie: boolean;
}

function readConfig(script: HTMLScriptElement | null): Config | undefined {
  const data = script?.dataset;
  const site = data?.site;
  if (!site) return undefined;
  const collector = data.api ?? (script?.src ? new URL(script.src, location.href).origin : undefined);
  if (!collector) return undefined;
  const api = new URL(collector, location.href);
  const bare = (host: string) => host.trim().toLowerCase().replace(/^www\./, "");
  return {
    site,
    api: api.href.replace(/\/+$/, ""),
    consentRequired: data.consent === "required",
    ownHosts: [bare(location.hostname), ...(data.domains ?? "").split(",").map(bare).filter(Boolean)],
    auto: data.auto !== "false",
    cookie: data.cookie === "true" && api.origin === location.origin,
  };
}

function referrerOf(config: Config): string {
  if (!document.referrer) return "";
  try {
    const host = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, "");
    return config.ownHosts.includes(host) ? "" : document.referrer;
  } catch {
    return "";
  }
}

type Extra = Pick<BrowserEvent, "properties" | "revenue" | "anon_id">;

function createEmitter(config: Config, store: StateStore) {
  let chain: Promise<unknown> = Promise.resolve();
  const sendOptions = (): SendOptions => (config.cookie ? { cookieAnonId: store.read().anonId } : {});

  async function build(name: string, extra: Extra): Promise<BrowserEvent | undefined> {
    const { [EMAIL_PROPERTY]: email, ...properties } = extra.properties ?? {};
    const hashed = typeof email === "string" ? await hashEmail(email) : undefined;
    const state = store.read();
    const now = Date.now();
    const { session, isEntry } = nextSession(state.session, now, pageTags(location), uuidv7, {
      referrer: referrerOf(config),
      landing: location.pathname + location.search,
    });
    store.write({ ...state, session });
    const url = location.href.split("#")[0]!;
    return {
      id: uuidv7(),
      ts: now,
      name,
      url,
      distinct_id: distinctIdOf(state),
      session_id: session.id,
      session_entry: isEntry,
      entry: session.entry,
      ...(Object.keys(properties).length > 0 ? { properties } : {}),
      ...(extra.revenue ? { revenue: extra.revenue } : {}),
      ...(hashed ? { email_hash: hashed, anon_id: state.anonId } : {}),
      ...(extra.anon_id ? { anon_id: extra.anon_id } : {}),
    };
  }

  return function emit(name: string, extra: Extra = {}): Promise<void> {
    const next = chain.then(async () => {
      const event = await build(name, extra);
      if (event) await send(config.api, { v: 1, site: config.site, events: [event] }, sendOptions());
    });
    chain = next.catch(() => {});
    return next;
  };
}

export function install(script: HTMLScriptElement | null): Tallyo | undefined {
  const config = readConfig(script);
  if (!config) return undefined;
  const store = createStore(config.site, config.consentRequired);
  const emit = createEmitter(config, store);
  const reset = () => store.write(fresh());
  const api: Tallyo = {
    pageview: () => void emit(PAGEVIEW_EVENT),
    track: (event: string, properties?: Properties) => void emit(event, properties ? { properties } : {}),
    revenue: (order) => {
      const currency = order.currency.toUpperCase();
      if (!(CURRENCIES as readonly string[]).includes(currency)) {
        console.warn(`tallyo: unsupported currency ${order.currency}`);
        return;
      }
      void emit(order.event ?? "purchase", {
        ...(order.properties ? { properties: order.properties } : {}),
        revenue: { order_id: order.orderId, amount: order.amount, currency: currency as (typeof CURRENCIES)[number] },
      });
    },
    identify: (userId: string) => {
      const state = store.read();
      if (state.userId === userId) return;
      if (state.userId !== undefined) reset();
      const anonId = store.read().anonId;
      void emit(IDENTIFY_EVENT, { anon_id: anonId });
      store.write({ ...store.read(), userId });
    },
    reset,
    consent: (granted: boolean) => {
      if (granted) store.persist();
    },
    getDistinctId: () => distinctIdOf(store.read()),
    getSessionId: () => store.read().session?.id ?? "",
  };
  flushParked(config.api, config.site, config.cookie ? { cookieAnonId: store.read().anonId } : {});
  if (config.auto) {
    api.pageview();
    watchNavigation(api.pageview);
  }
  return api;
}

declare global {
  interface Window {
    tallyo?: Tallyo;
  }
}

if (typeof window !== "undefined" && !window.tallyo) {
  const installed = install(document.currentScript as HTMLScriptElement | null);
  if (installed) window.tallyo = installed;
}
