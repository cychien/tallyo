import { hashEmail } from "../../ingest/email.js";
import { nextSession } from "../../ingest/session.js";
import { EMAIL_PROPERTY, IDENTIFY_EVENT, PAGEVIEW_EVENT } from "../../ingest/vocabulary.js";
import type { BrowserEvent } from "../../ingest/wire.js";
import type { Properties, Tallyo } from "./api.js";
import { pageTags, watchNavigation } from "./page.js";
import { createStore, distinctIdOf, type StateStore } from "./state.js";
import { flushParked, send, uuidv7 } from "./transport.js";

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
}

function readConfig(script: HTMLScriptElement | null): Config | undefined {
  // TODO: dataset.site required; api default "https://t.tallyo.app"; ownHosts = [location.hostname
  // without www, ...dataset.domains]; consentRequired = dataset.consent === "required".
  void script;
  throw new Error("not implemented");
}

function emit(
  config: Config,
  store: StateStore,
  name: string,
  extra: Pick<BrowserEvent, "properties" | "revenue" | "anon_id">,
): void {
  // TODO:
  // const state = store.read(); const now = Date.now()
  // const { session, isEntry } = nextSession(state.session, now, pageTags(location), uuidv7,
  //   { referrer: referrer host in config.ownHosts ? "" : document.referrer, landing:
  //   location.pathname + location.search })
  // email = extra.properties?.[EMAIL_PROPERTY]: always removed from properties; when a string,
  //   chain(await hashEmail(email)) -> { email_hash, anon_id: state.anonId } (undefined -> dropped)
  // store.write({ ...state, session })
  // send(config.api, { v: 1, site: config.site, events: [{ id: uuidv7(), ts: now, name, url: href
  //   without hash, distinct_id: distinctIdOf(state), session_id: session.id, session_entry:
  //   isEntry, entry: session.entry, ...extra }] })
  void config;
  void store;
  void name;
  void extra;
  void nextSession;
  void pageTags;
  void hashEmail;
  void EMAIL_PROPERTY;
  void distinctIdOf;
  void send;
  void uuidv7;
}

export function install(script: HTMLScriptElement | null): Tallyo | undefined {
  const config = readConfig(script);
  if (!config) return undefined;
  const store = createStore(config.site, config.consentRequired);
  const api: Tallyo = {
    pageview: () => emit(config, store, PAGEVIEW_EVENT, {}),
    track: (event: string, properties?: Properties) =>
      emit(config, store, event, properties ? { properties } : {}),
    revenue: (order) => {
      // TODO: emit(order.event ?? "purchase", { properties, revenue: { order_id, amount, currency } })
      void order;
    },
    identify: (userId: string) => {
      // TODO: same user -> nothing; another user already set -> reset() first; else
      // emit($identify, { anon_id: anonId }) then store userId (distinct_id becomes userId).
      void userId;
      void IDENTIFY_EVENT;
    },
    reset: () => {
      // TODO: new anonId, no userId, no session.
    },
    consent: (granted: boolean) => {
      if (granted) store.persist();
    },
    getDistinctId: () => distinctIdOf(store.read()),
    getSessionId: () => store.read().session?.id ?? "",
  };
  flushParked(config.api);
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
