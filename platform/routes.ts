import type { Database } from "@parlor/data";
import type { ServerPlugin } from "@parlor/server";

import { publishChanged } from "../edge/index.js";
import { platform } from "./index.js";

/**
 * The app's HTTP surface that is not an action, because no person or agent calls it:
 *
 * - `POST /_parlor/tallyo/jobs/minute` (public route, `Authorization: Bearer $JOBS_SECRET`): the
 *   pipeline Worker's cron calls it, because Parlor has no scheduler and its Worker's own
 *   `scheduled()` is inert. It republishes any site whose edge projection changed (D37); the
 *   billing usage cycle joins it with billing (phase 9).
 *
 * Each handler is a few lines of wiring: the policy lives in `billing/` and `edge/`.
 */
export function tallyoRoutes(): ServerPlugin {
  return {
    name: "tallyo",
    setup: (host) => ({
      routes: [
        {
          method: "POST",
          path: "/jobs/minute",
          access: "public",
          handle: async (request) => {
            if (!(await jobSecretMatches(request))) return new Response(null, { status: 401 });
            if (!host.database) return new Response(null, { status: 500 });
            try {
              const db = host.database.read() as Database;
              const { written } = await publishChanged(db, platform());
              return Response.json({ published: written });
            } catch (error) {
              console.error(JSON.stringify({ event: "job_failed", job: "minute", error: String(error) }));
              return new Response(null, { status: 500 });
            }
          },
        },
      ],
    }),
  };
}

async function jobSecretMatches(request: Request): Promise<boolean> {
  const expected = process.env.JOBS_SECRET;
  const presented = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!expected || !presented) return false;
  const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(expected), digest(presented)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}
