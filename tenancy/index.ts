/**
 * Tenancy: who is calling, which org they act in, what role they hold there, and which sites the
 * org owns. Orgs are Parlor scopes (`ctx.scope`), API keys are org-bound principals.
 */
export { type OrgAccess, authorize, roleOf } from "./access.js";
export { API_KEY_PREFIX, type IssuedKey, issueApiKey, sha256Hex, verifyApiKey } from "./api-keys.js";
export { apiKeyVerifier, demoToken } from "./key-verifier.js";
export {
  type ApiKeyId,
  apiKeyIdSchema,
  asEntityId,
  type ChSiteId,
  type DashboardId,
  dashboardIdSchema,
  type EntityId,
  type ExperimentId,
  type EmbedId,
  type ShareId,
  embedIdSchema,
  shareIdSchema,
  experimentIdSchema,
  type GoalId,
  goalIdSchema,
  type InvitationId,
  type LinkId,
  linkIdSchema,
  newId,
  type OrgId,
  randomBase62,
  orgIdSchema,
  type ReportId,
  reportIdSchema,
  type RevenueConnectionId,
  type SiteId,
  siteIdSchema,
} from "./ids.js";
export { type Caller, callerOf, type KeyCaller } from "./principal.js";
export { atLeast, KEY_ROLES, type KeyRole, type Role, ROLES } from "./roles.js";
export {
  createScopeResolver,
  formatScope,
  type Membership,
  ORG_HEADER,
  type OrgScope,
  parseScope,
  requireOrgScope,
  type Scope,
} from "./scope.js";
export { type RollupReadiness, resolveSite, type SiteHandle, type SiteHistory } from "./site.js";
