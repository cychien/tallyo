import { createRegistry } from "@parlor/core/registry";

import { accountActions } from "./account.js";
import { activityActions } from "./activity.js";
import { apiKeyActions } from "./api-keys.js";
import { billingActions } from "./billing.js";
import { embedActions } from "./embeds.js";
import { goalActions } from "./goals.js";
import { linkDomainActions } from "./link-domains.js";
import { linkActions } from "./links.js";
import { memberActions } from "./members.js";
import { notificationActions } from "./notifications.js";
import { orgActions } from "./orgs.js";
import { queryActions } from "./query.js";
import { reportActions } from "./reports.js";
import { revenueActions } from "./revenue.js";
import { searchConsoleActions } from "./search-console.js";
import { siteActions } from "./sites.js";
import { visitorExclusionActions } from "./visitor-exclusions.js";
import { visitorActions } from "./visitors.js";

/**
 * Every action is a UI hook, an HTTP endpoint and an MCP tool (D21). Growth experiments
 * (./experiments.ts) are switched off for now, so their actions are left out.
 */
export const registry = createRegistry({
  ...accountActions,
  ...orgActions,
  ...memberActions,
  ...siteActions,
  ...goalActions,
  ...linkActions,
  ...linkDomainActions,
  ...embedActions,
  ...queryActions,
  ...activityActions,
  ...visitorActions,
  ...visitorExclusionActions,
  ...reportActions,
  ...searchConsoleActions,
  ...revenueActions,
  ...apiKeyActions,
  ...billingActions,
  ...notificationActions,
});
