import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";

import type { Mailer } from "../platform/mailer.js";
import { memberships, orgs, user } from "../schema/index.js";

export interface Notice {
  readonly subject: (org: string) => string;
  readonly text: string;
}

/** "11/24 16:20" in Taiwan, where Tallyo's customers read their mail. */
export function taipei(at: Date): string {
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
}

export function ownersOf(db: Database, scope: string) {
  return db
    .select({ email: user.email, org: orgs.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .innerJoin(orgs, eq(orgs.scope, memberships.scope))
    .where(and(eq(memberships.scope, scope), eq(memberships.role, "owner")));
}

/** One email to every owner of the org, with a link to `path` (the billing page unless said otherwise). */
export async function notifyOwners(
  deps: { readonly db: Database; readonly mailer: Mailer; readonly origin: string },
  scope: string,
  notice: Notice,
  path = "/billing",
): Promise<void> {
  const owners = await ownersOf(deps.db, scope);
  if (owners.length === 0) return;
  await deps.mailer.send({
    to: owners.map((owner) => owner.email),
    subject: notice.subject(owners[0]!.org),
    text: `${notice.text}\n\n${deps.origin}${path}\n`,
  });
}
