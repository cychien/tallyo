// Tallyo's server.ts once it depends on the D38 Parlor release. Diff against ../../server.ts:
// two options added; nothing else in the app changes for them.
import { chat } from "@parlor/chat/server";
import { createDatabase } from "@parlor/data";
import { createServer } from "@parlor/server";

import { registry } from "../../actions/index.js";
import { confirmationFor, visibleActions } from "../../actions/policies.js";
import { createAuth } from "./auth.js";
import { tallyoRoutes } from "../../platform/routes.js";
import { createScopeResolver } from "../../tenancy/index.js";

const database = await createDatabase({ migrationsFolder: "migrations" });

export default createServer({
  actions: registry,
  database,
  scope: createScopeResolver(() => database.db),
  plugins: [chat(), tallyoRoutes()],
  auth: createAuth(database),
  // D38 PR 2: a viewer's agent, or a viewer key, lists only what it can run.
  visible: (caller, request) => visibleActions(caller, request, () => database.db),
  // D38 PR 3: keys never wait for an approval nobody can give.
  confirmation: confirmationFor,
});
