import { chat } from "@parlor/chat/server";
import { createDatabase } from "@parlor/data";
import { createServer } from "@parlor/server";

import { registry } from "./actions/index.js";
import { createAuth } from "./auth.js";
import { tallyoRoutes } from "./platform/routes.js";
import { createScopeResolver } from "./tenancy/index.js";

const database = await createDatabase({ migrationsFolder: "migrations" });

export default createServer({
  actions: registry,
  database,
  scope: createScopeResolver(() => database.db),
  plugins: [chat(), tallyoRoutes()],
  auth: createAuth(database),
});
