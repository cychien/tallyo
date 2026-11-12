# Notifications

Good news, in seconds: a new order, a goal reached, a new source, a traffic surge, and a few system
messages such as a member joining. Every notification, now and later, goes through one engine in
`notifications/`; a feature only describes a kind and publishes signals.

## Flow

```
pipeline consumer ──batch written──▶ POST /_parlor/tallyo/jobs/fresh {sites}   (seconds)
pipeline cron ─────every minute───▶ POST /_parlor/tallyo/jobs/minute            (window checks, flush)
actions ───────────────────────────▶ publish(signal)                             (system messages)
                                          │
                                          ▼
                      detectors (notifications/detect.ts) read ClickHouse through
                      analytics/notable.ts and turn rows into signals
                                          │
                                          ▼
  publish(signals): ledger ─▶ audience ─▶ preferences ─▶ merge ─▶ channels
```

1. **Ledger** (`notification_signals`): each signal has a key (`order:<event id>`, `surge:<site>:<3 h
   bucket>`). Inserting it is the exactly-once gate, so overlapping reads and retried nudges never
   notify twice. Keys expire when they can no longer recur.
2. **Audience**: the kind says who hears it: every member of the org, or its owners only.
3. **Preferences** (`notification_settings`): a person turns kinds on or off, for every org and
   site at once. Kinds have a default.
4. **Merge**: a notification is open for a window after its first signal. A signal of the same
   group (kind and site) inside the window updates it (count, totals, latest) instead of adding one.
   The window is 15 minutes, 60 when the group was busy in the last three hours, so a busy site gets
   fewer, fuller notifications and a quiet one hears every order.
5. **Channels**: in the app (the bell; open pages refetch through `announce`) and Web Push to the
   phones a person installed Tallyo on. A new notification pushes at once; a merged one pushes once
   more when its window closes, under the same tag, replacing the first on the phone. No email, ever.

## Timeliness

The pipeline acks a batch within about 5 s of the hit. Right after ClickHouse acknowledges the
insert it posts the sites it wrote to the app, which reads only rows inserted since that site's
cursor (`notification_cursors`, by `inserted_at`, with an overlap the ledger dedupes). Nudges are
coalesced: one detection pass runs at a time and the next covers every site nudged meanwhile. The
minute job re-reads every site active in the last hour, so a lost nudge delays a notification by at
most a minute.

## Adding a notification

1. Add a kind to `notifications/kinds.ts`: label, category (`news` or `system`), audience, default,
   how facts merge and how it reads (title, body, link).
2. Publish signals of it: from a detector for analytics news, or from the action where the thing
   happens for a system message (`publishInBackground`).
3. A new channel (Telegram, Slack, Discord) implements `Channel` in `notifications/channels/` and
   keeps its own connections table; the engine hands it each delivery.

Messages a page banner already shows (billing, plan limits) stay out of notifications.

## Push

Web Push with VAPID (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, base64url; `pnpm tsx scripts/vapid.ts`
prints a pair). Payloads are encrypted with aes128gcm (RFC 8291) on WebCrypto, so it runs in the
Durable Object. A service worker of its own, `public/push/sw.js` on scope `/push/`, owns the
subscriptions and shows them, apart from the app shell's caching worker. iPhones need iOS 16.4+ and
Tallyo added to the home screen; Android Chrome subscribes from the browser.
