import { chat } from "@parlor/chat/server";
import { createDatabase } from "@parlor/data";
import { createServer } from "@parlor/server";

import { registry } from "./actions/index.js";
import { confirmationFor, visibleActions } from "./actions/policies.js";
import { createAuth } from "./auth.js";
import { readEnvironment } from "./platform/environment.js";
import { tallyoRoutes } from "./platform/routes.js";
import { chatUi } from "./src/agent/chat-ui-catalog.js";
import { createScopeResolver } from "./tenancy/index.js";

const { preview } = readEnvironment(process.env);
// Node-only, so a Workers build never loads it.
const previewPlugin = preview ? (await import("./preview/index.js")).startPreview(preview) : undefined;

const database = await createDatabase({ migrationsFolder: "migrations" });

export default createServer(() => ({
  actions: registry,
  database,
  scope: createScopeResolver(() => database.db),
  plugins: [
    chat({ ui: chatUi }),
    tallyoRoutes(),
    ...(previewPlugin ? [previewPlugin] : []),
  ],
  auth: createAuth(database),
  // D38: a viewer's agent, or a viewer key, lists only what it can run.
  visible: (caller, request) => visibleActions(caller, request, () => database.db),
  // D38: keys never wait for an approval nobody can give; an unattended key's owner waived it.
  confirmation: confirmationFor,
}));
