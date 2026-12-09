import type { ServerPlugin } from "@parlor/server";

import { reviewerSessionCookies } from "../auth.js";
import type { Preview } from "../platform/environment.js";
import { platform } from "../platform/index.js";
import { sendNoindex } from "./noindex.js";
import { previewRoutes } from "./routes.js";

/** Preview mode in this server process: every response noindex, and the preview's routes. */
export function startPreview(preview: Preview): ServerPlugin {
  sendNoindex();
  return previewRoutes(preview, { platform, signIn: ({ email, password }) => reviewerSessionCookies(email, password) });
}
