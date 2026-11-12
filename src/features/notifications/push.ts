/**
 * This browser's side of Web Push (docs/notifications.md): what the device is, whether it can
 * subscribe here or must be added to the home screen first, and the subscription itself, kept by
 * the push worker on its own scope so the app shell's caching worker is never involved.
 */
const WORKER = "/push/sw.js";
const SCOPE = "/push/";

export type PushPlace =
  /** Not a phone: notifications are only pushed to phones. */
  | "desktop"
  /** An iPhone or iPad in Safari: Tallyo must be added to the home screen first. */
  | "ios-browser"
  /** A phone that can subscribe right here: the installed app, or Android's browser. */
  | "ready"
  /** A phone whose browser has no Web Push (an in-app browser, an old iOS). */
  | "unsupported";

export function isIos(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isPhone(): boolean {
  return isIos() || /Android/.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { readonly standalone?: boolean }).standalone === true;
}

export function pushPlace(): PushPlace {
  if (!isPhone()) return "desktop";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIos() && !isStandalone()) return "ios-browser";
  return supported ? "ready" : "unsupported";
}

/** What settings calls this phone. */
export function deviceName(): string {
  if (/iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  if (isIos()) return "iPhone";
  return "Android";
}

/** The push endpoint this browser already holds, if any. */
export async function currentEndpoint(): Promise<string | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  const subscription = await registration?.pushManager.getSubscription();
  return subscription?.endpoint ?? null;
}

export interface NewSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly device: string;
}

export class PushDenied extends Error {}

/** Asks for permission (call it from a tap) and subscribes with the app's push key. */
export async function subscribe(pushKey: string): Promise<NewSubscription> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new PushDenied("Notifications are blocked for Tallyo");
  const registration = await activated(await navigator.serviceWorker.register(WORKER, { scope: SCOPE }));
  const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytesOf(pushKey) });
  const json = subscription.toJSON();
  return { endpoint: subscription.endpoint, p256dh: json.keys!.p256dh!, auth: json.keys!.auth!, device: deviceName() };
}

/** Drops this browser's subscription, if it has one. */
export async function unsubscribe(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
}

/** The push worker asks an open page to go where a tapped notification points. */
export function onPushOpen(open: (url: string) => void): () => void {
  if (!("serviceWorker" in navigator)) return () => {};
  const listener = (event: MessageEvent) => {
    const data = event.data as { readonly type?: string; readonly url?: string } | null;
    if (data?.type === "tallyo:open" && data.url) open(data.url);
  };
  navigator.serviceWorker.addEventListener("message", listener);
  return () => navigator.serviceWorker.removeEventListener("message", listener);
}

/** Subscribing needs an active worker; a first registration is still installing. */
function activated(registration: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  return new Promise((resolve) => {
    const worker = registration.installing ?? registration.waiting;
    if (registration.active || !worker) return resolve(registration);
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") resolve(registration);
    });
  });
}

function bytesOf(base64url: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64url.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (base64url.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
