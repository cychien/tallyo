# @tallyo/server

Send events and revenue to [Tallyo](https://gettallyo.com) from your server, joined to the visitor's browser session, so a sign-up or a payment is credited to the visit and the source that led to it.

Zero dependencies, `fetch` only: Node 20+, Cloudflare Workers, Deno and Bun.

[繁體中文](#繁體中文)

## Install

```sh
npm install @tallyo/server
```

Get a server key in Tallyo: your site's settings, **Server API**, **Generate key**. Keep it in an environment variable; it is shown only once.

## Use

```ts
import { createTallyo } from "@tallyo/server";

const tallyo = createTallyo({ key: process.env.TALLYO_SERVER_KEY });

// In a request from the visitor's browser, e.g. right after sign-up:
await tallyo.track({
  event: "signup",
  distinctId: user.id,
  browser: tallyo.browser(request),
  properties: { plan: "pro" },
});
```

`browser(request)` reads the cookie the Tallyo snippet keeps on your site (`tly_<public key>`). With it the event lands in the visitor's current session, with that session's source, and the browser's anonymous history joins `distinctId`. It accepts a `Request`, a `Headers` or a raw `Cookie` header. Without the cookie the event still counts, credited to the person's latest visit.

### Revenue from a payment webhook

A payment provider's webhook comes from the provider's server, not the visitor's browser, so it carries no Tallyo cookie. Save the visitor's browser with the order at checkout and pass it back when the payment is confirmed:

```ts
// At checkout, in the visitor's request:
await db.orders.update(order.id, { tallyo: tallyo.browser(request) });

// In the webhook:
await tallyo.revenue({
  distinctId: order.userId,
  orderId: order.id,
  amount: 1990,
  currency: "TWD",
  browser: order.tallyo,
});
```

Revenue is de-duplicated by `orderId`, together with revenue the browser snippet sends.

### Identify

```ts
const { anonId } = tallyo.browser(request);
if (anonId) await tallyo.identify({ userId: user.id, anonId });
```

`track` and `revenue` with a `browser` already do this.

## Behavior

- **Never throws.** A failure goes to `onError` (default `console.warn`) and the call resolves `{ ok: false }`. Analytics never breaks your request.
- **Retries** a network failure, timeout, 429 or 5xx (after 250 ms, then 1 s) with the same event ids, which Tallyo stores once.
- **No key, no calls.** Without `key` every call resolves at once, so development and tests need no setup.
- On serverless platforms, keep the work alive after responding, e.g. `ctx.waitUntil(tallyo.track(...))` on Cloudflare Workers.

## Options

| Option | Default | |
| --- | --- | --- |
| `key` | | The site's server key, `sk_...`. |
| `endpoint` | `https://t.gettallyo.com` | The collector's origin. |
| `timeoutMs` | `5000` | Per attempt. |
| `retryDelaysMs` | `[250, 1000]` | Delays before each retry. |
| `onError` | `console.warn` | Receives a `TallyoError` with `status` and `detail`. |
| `fetch` | global `fetch` | |

Each call resolves `{ ok, accepted, rejected }`, where `rejected` lists events Tallyo refused, by index, with a reason.

---

## 繁體中文

從你的伺服器把事件和營收送到 [Tallyo](https://gettallyo.com)，並接上訪客瀏覽器的那次造訪，讓註冊或付款算進帶來它的造訪和來源。

零依賴，只用 `fetch`：Node 20 以上、Cloudflare Workers、Deno、Bun 都能用。

### 安裝

```sh
npm install @tallyo/server
```

到 Tallyo 網站設定的「伺服器 API」按「產生金鑰」，把金鑰存進環境變數，它只會顯示一次。

### 使用

```ts
import { createTallyo } from "@tallyo/server";

const tallyo = createTallyo({ key: process.env.TALLYO_SERVER_KEY });

// 在訪客瀏覽器發出的請求裡，例如註冊成功時：
await tallyo.track({ event: "signup", distinctId: user.id, browser: tallyo.browser(request) });
```

`browser(request)` 讀取 Tallyo 追蹤碼在你網站上留下的 cookie（`tly_<public key>`）。帶上它，事件會算進訪客當下這次造訪和它的來源，瀏覽器先前的匿名紀錄也會併到 `distinctId`。沒有 cookie 時事件照樣計入，算進這個人最近一次造訪。

### 金流通知的營收

金流通知是金流商的伺服器送來的，不會帶訪客的 cookie。請在結帳時把 `tallyo.browser(request)` 存進訂單，付款確認時再帶回來：

```ts
// 結帳時，在訪客的請求裡：
await db.orders.update(order.id, { tallyo: tallyo.browser(request) });

// 金流通知裡：
await tallyo.revenue({ distinctId: order.userId, orderId: order.id, amount: 1990, currency: "TWD", browser: order.tallyo });
```

營收以 `orderId` 去重，和追蹤碼送的營收一起去重。

### 行為

- **不會丟出錯誤**：失敗交給 `onError`（預設 `console.warn`），呼叫回傳 `{ ok: false }`，不會讓你的請求失敗。
- **自動重試**網路錯誤、逾時、429 和 5xx，並沿用同一個事件 id，Tallyo 只會存一筆。
- **沒有金鑰就不送**：沒設 `key` 時每個呼叫立即結束，開發和測試不用設定。
- 在 serverless 平台上，回應後要讓工作繼續跑完，例如 Cloudflare Workers 的 `ctx.waitUntil(tallyo.track(...))`。
