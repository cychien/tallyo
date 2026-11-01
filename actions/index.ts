import { createRegistry } from "@parlor/core/registry";

import { apiKeyActions } from "./api-keys.js";
import { billingActions } from "./billing.js";
import { goalActions } from "./goals.js";
import { memberActions } from "./members.js";
import { orgActions } from "./orgs.js";
import { queryActions } from "./query.js";
import { reportActions } from "./reports.js";
import { siteActions } from "./sites.js";

/** Every action is a UI hook, an HTTP endpoint and an MCP tool (D21). */
export const registry = createRegistry({
  ...orgActions,
  ...memberActions,
  ...siteActions,
  ...goalActions,
  ...queryActions,
  ...reportActions,
  ...apiKeyActions,
  ...billingActions,
});
