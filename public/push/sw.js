// Tallyo's push worker (docs/notifications.md). It owns the Web Push subscriptions on its own
// scope, apart from the app shell's caching worker at /sw.js, and only shows and opens them.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const message = event.data ? event.data.json() : null;
  if (!message) return;
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      tag: message.tag,
      renotify: !message.quiet,
      silent: Boolean(message.quiet),
      icon: "/apple-touch-icon.png",
      badge: "/brand/mark-192.png",
      data: { url: message.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      // This worker controls no page, so it asks an open one to go there instead of navigating it.
      if (open) {
        open.postMessage({ type: "tallyo:open", url });
        return open.focus();
      }
      return self.clients.openWindow(url);
    })(),
  );
});
