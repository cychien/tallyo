import { hashEmail } from "../../ingest/email.js";
import { nextSession } from "../../ingest/session.js";
import { CURRENCIES, EMAIL_PROPERTY, IDENTIFY_EVENT, PAGE_TITLE_MAX, PAGEVIEW_EVENT } from "../../ingest/vocabulary.js";
import type { BrowserEvent } from "../../ingest/wire.js";
import type { Properties, Tallyo } from "./api.js";
import { tagCheckout } from "./checkout.js";
import { bareHost, decodeLink, decorate, takeLink } from "./link.js";
import { pageTags, watchNavigation } from "./page.js";
import { createStore, distinctIdOf, fresh, type StateStore, type VisitorState } from "./state.js";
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
  return {
    site,
    api: api.href.replace(/\/+$/, ""),
    consentRequired: data.consent === "required",
    ownHosts: [bareHost(location.hostname), ...(data.domains ?? "").split(",").map(bareHost).filter(Boolean)],
    auto: data.auto !== "false",
    cookie: data.cookie === "true" && api.origin === location.origin,
  };
}

function referrerOf(config: Config): string {
  if (!document.referrer) return "";
  try {
    return config.ownHosts.includes(bareHost(new URL(document.referrer).hostname)) ? "" : document.referrer;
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
      ...(name === PAGEVIEW_EVENT && document.title.trim() ? { title: document.title.trim().slice(0, PAGE_TITLE_MAX) } : {}),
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

type Emit = ReturnType<typeof createEmitter>;

/**
 * The visitor a cross-domain link brought becomes this browser's visitor on this origin. A browser
 * already signed in here keeps its user and claims the linked anonymous history with `$identify`;
 * one signed in as someone else ignores the link.
 */
function adopt(store: StateStore, linked: VisitorState, emit: Emit): void {
  const current = store.read();
  if (current.userId === undefined) {
    store.write(linked);
    return;
  }
  if (linked.userId !== undefined && linked.userId !== current.userId) return;
  store.write({ ...current, session: linked.session ?? current.session });
  if (linked.userId === undefined && linked.anonId !== current.anonId) void emit(IDENTIFY_EVENT, { anon_id: linked.anonId });
}

const WATCHED_LINKS = "__tallyoLinks";

/** Attaches the visitor to a followed link just before the browser reads its href. */
function watchLinks(decorateHref: (href: string) => string): void {
  const marked = document as Document & { [WATCHED_LINKS]?: boolean };
  if (marked[WATCHED_LINKS]) return;
  marked[WATCHED_LINKS] = true;
  const onActivate = (event: Event) => {
    const target = event.target as Element | null;
    const anchor = target?.closest?.("a[href], area[href]") as HTMLAnchorElement | HTMLAreaElement | null | undefined;
    if (!anchor) return;
    const decorated = decorateHref(anchor.href);
    if (decorated !== anchor.href) anchor.href = decorated;
  };
  for (const type of ["pointerdown", "click", "auxclick"]) document.addEventListener(type, onActivate, true);
}

/** A browser driven by WebDriver, Puppeteer, Playwright, PhantomJS, Nightmare, Cypress or ChromeDriver says so. */
function isAutomated(): boolean {
  const scope = globalThis as typeof globalThis & Partial<Record<"_phantom" | "callPhantom" | "__nightmare" | "Cypress" | "domAutomation" | "domAutomationController", unknown>>;
  return (
    scope.navigator?.webdriver === true ||
    scope._phantom !== undefined ||
    scope.callPhantom !== undefined ||
    scope.__nightmare !== undefined ||
    scope.Cypress !== undefined ||
    scope.domAutomation !== undefined ||
    scope.domAutomationController !== undefined
  );
}

const ignore: Emit = () => Promise.resolve();

/**
 * A page the browser prerenders (speculation rules, the address bar's guess) may never be opened:
 * its events wait until a person activates it, and are dropped with it otherwise.
 */
function whenShown(emit: Emit): Emit {
  const page = globalThis.document as (Document & { prerendering?: boolean }) | undefined;
  if (!page?.prerendering) return emit;
  const waiting: (() => void)[] = [];
  page.addEventListener("prerenderingchange", () => waiting.splice(0).forEach((send) => send()), { once: true });
  return (name, extra) => (page.prerendering ? new Promise((resolve) => waiting.push(() => void emit(name, extra).then(resolve, resolve))) : emit(name, extra));
}

export function install(script: HTMLScriptElement | null): Tallyo | undefined {
  const config = readConfig(script);
  if (!config) return undefined;
  const store = createStore(config.site, config.consentRequired);
  const automated = isAutomated();
  const emit = automated ? ignore : whenShown(createEmitter(config, store));
  const reset = () => store.write(fresh());
  const decorateHref = (href: string) => tagCheckout(decorate(href, store.read(), Date.now(), config.ownHosts, location), store.read(), location);
  const link = takeLink(location, history);
  const linked = link === undefined ? undefined : decodeLink(link, Date.now());
  if (linked) adopt(store, linked, emit);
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
    decorate: decorateHref,
  };
  if (!automated) flushParked(config.api, config.site, config.cookie ? { cookieAnonId: store.read().anonId } : {});
  watchLinks(decorateHref);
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
