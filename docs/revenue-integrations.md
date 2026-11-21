# Revenue integrations

A site's admin connects the platform the site gets paid through, once, in Site settings → Payments.
From then on every paid order becomes the site's revenue (a `purchase` event with revenue), joined
to the visit that led to it, with no code on the site. Attribution itself is unchanged: an order
only has to reach the right visitor, and the existing models credit the source.

Built: **Polar**, **Teachable**. Planned: the platforms under [Next](#next).

## How an order reaches the visitor

Each platform needs three things, and every integration is described by them:

1. **Connecting**: a token the admin pastes (Polar Organization Access Token, Teachable API key) or
   an OAuth grant. Stored sealed (`platform/sealer.ts`, keyed off the app secret).
2. **Where orders come from**: a webhook Tallyo registers on the platform (Polar), or a read the
   minute job makes (Teachable has no webhook API).
3. **Who bought**, most precise first:
   - **The visitor the checkout carried.** t.js adds `<anonymous id>_<session id>`
     (`ingest/visitor-ref.ts`) to the platform's checkout links when the visitor clicks one
     (`script/src/checkout.ts`), in the parameter the platform copies onto the order. The order then
     lands in that exact session.
   - **The visitor the customer first bought as.** The first order that carries a visitor makes it
     the platform customer's (`revenue_customers`). A later order of that customer carrying none, as
     a subscription renewal never passes a checkout, is sent as that visitor: renewals add to the
     same person's revenue, credited by the attribution model like any of their conversions
     (`first_touch` keeps the source that brought them; `last_non_direct` looks 90 days back).
   - **The site's own user id**, when the platform carries it (Polar's `external_customer_id`) and
     the site passes the same id to `tallyo.identify`.
   - **The platform's customer**, with the buyer's email: the collector hashes it (D53), so the
     order joins whichever person that email already belongs to, and a renewal months later joins
     the first purchase.

## The path an order takes

```
platform ──webhook──▶ app  POST /webhooks/revenue/polar?connection=<id>   (signature checked)
platform ◀──read──── app  minute job, revenue.syncTeachable
                       │
                       ▼  sendOrder (sdk/server.ts), key sk_<public key>_<derived secret>
                     collector  POST /v1/events   ──▶ queue ──▶ pipeline ──▶ ClickHouse
```

- Orders go through the collector like any server event, so screening, identity and dedupe are the
  ones every event gets. The app sends them under a per-site key whose secret is derived from the
  app secret and the site id (`revenue/ingest-key.ts`), never stored; its hash joins the site's
  ingest hashes in the collector's config (`edge/`) while the site has a connection.
- The event id is derived from the platform and order id (`orderEventId`), and revenue is
  de-duplicated by `order_id` (`<platform>_<order id>`), so a redelivered webhook or a re-read page
  stores once.
- A webhook whose order the collector did not take answers 503, so the platform delivers it again.
  A Teachable read that did not finish keeps its cursor.
- A link counts orders from the moment it connects; earlier orders are not brought in.

## Not yet

- **Refunds.** Revenue amounts are non-negative; a refund needs a refund event and queries that net
  it out. Polar sends `order.refunded`, Teachable lists `amount_refunded`.
- **Orders from before connecting.** Left out on purpose; bringing them in would need a backfill
  path past the collector's 7-day window.
- **Polar OAuth.** One-click connect needs Tallyo registered as a Polar OAuth client
  (Account settings → Developer); the token flow then becomes an authorize redirect.
- **Teachable's Liquid identify** is from Teachable's documented `current_user`; confirm on a real
  school that `{{ current_user.id }}` renders in Code Snippets.

## Next

Ordered by how little the site's owner has to do, and how much of Tallyo's market sells through it.

| Platform | Connect | Orders | Who bought | Notes |
|---|---|---|---|---|
| **Stripe** | Restricted key with `webhook_endpoints` write, or Stripe Apps OAuth | Webhook `checkout.session.completed`, created through the API | t.js adds `client_reference_id` to Payment Links (`buy.stripe.com`); `[A-Za-z0-9_-]` only, up to 200 characters, which the visitor reference fits | Checkout API users pass `client_reference_id` or `metadata` themselves |
| **Lemon Squeezy** | API key | Webhook `order_created`, created through the API | t.js adds `checkout[custom][tallyo]=<ref>`; it comes back as `meta.custom_data` | No OAuth |
| **Gumroad** | OAuth app (Tallyo registers one, no review) | `PUT /v2/resource_subscriptions` for `sale`, `refund` | Any query parameter on a product URL comes back in the sale's `url_params`; confirm the resource subscription payload carries it | |
| **EasyStore** | OAuth partner app, shareable by private link without review | Webhooks `order/paid`, `refund/create`, `app/uninstall` (HMAC `Easystore-Hmac-Sha256`) | `write_script_tags` installs t.js on the storefront and checkout pages, so the thank-you page can report the order number; confirm the page's order id on a development store | True one click |
| **Shopify** | DataFast's way: the merchant creates an app in the Dev Dashboard and pastes its client id and secret; or a public app after review | Webhook `orders/paid` | t.js on the storefront (ScriptTag) writes the visitor to the cart's attributes; they come back as the order's `note_attributes`. The checkout and thank-you pages need a Web Pixel extension | |
| **WooCommerce** | `/wc-auth/v1/authorize`: one click in WordPress returns REST keys to a callback | `POST /wp-json/wc/v3/webhooks` for `order.paid` (signature `X-WC-Webhook-Signature`) | t.js recognizes `/checkout/order-received/<id>/` and reports the order id; or a small WordPress plugin | Script install needs the plugin or the owner |
| **SHOPLINE** | OAuth app (developer.shopline.com) | Webhook subscription API | Script tags API, like EasyStore | Large in Taiwan and Hong Kong |
| **Thinkific** | OAuth app (Partner Portal) | Webhooks API `order.created`, registered on install | Site Scripts API installs t.js; identify the signed-in student like Teachable | Easier than Teachable: no manual paste |
| **Paddle** | API key | Notification settings API | Paddle.js opens checkout in an overlay, so the reference has to go through `customData`; t.js would have to wrap `Paddle.Checkout.open` | Lower priority |
| **CYBERBIZ** | Partner OAuth app | Webhooks chosen in the partner console | Unknown whether scripts can be installed | Needs a partner account to evaluate |

Not a fit for one-click: ECPay, NewebPay and TapPay have no grant a third party can use; their
payment notifications go to a URL in the merchant's own code. Those sites use the AI prompt in
Site settings → Payments, which walks the owner's own AI through `tallyo.revenue()` on the
thank-you page or `@tallyo/server` in the payment webhook.

Hosted platforms with no API for third parties (Kajabi, Podia) work the way DataFast does them:
the owner pastes a line into the platform's thank-you page code that calls `tallyo.revenue()`.
