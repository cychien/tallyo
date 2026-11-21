/**
 * Revenue from the platforms a site sells on (docs/revenue-integrations.md): a site's admin links
 * Polar or Teachable once, and each paid order arrives as the site's revenue, joined to the visit
 * that led to it, with no code on the site. Orders go through the collector like any server event,
 * under a key the app derives per site (ingest-key.ts).
 */
export {
  type ConnectionRow,
  connectionsOf,
  connectPolar,
  connectTeachable,
  CredentialRefused,
  disconnect,
  handlePolarWebhook,
  POLAR_WEBHOOK_PATH,
  polarWebhookUrl,
  type RevenueKit,
  syncTeachable,
} from "./connections.js";
export { orderEventId, type PlatformOrder, sendOrder } from "./order.js";
export { polarClient, type PolarEnvironment, polarOrder } from "./polar.js";
export { teachableClient, teachableHeadCode, teachableOrder, teachablePurchaseCode } from "./teachable.js";
