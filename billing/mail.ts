import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";

import { type Email, renderEmail } from "../platform/email.js";
import type { Mailer } from "../platform/mailer.js";
import { memberships, orgs, user } from "../schema/index.js";

/** An email to an org's owners, from the org's name and the link its button leads to. */
export type Notice = (org: string, link: string) => Email;

const TAIPEI = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "2026/11/24 16:20" in Taiwan, where Tallyo's customers read their mail. */
export function taipei(at: Date): string {
  const part = Object.fromEntries(TAIPEI.formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.year}/${part.month}/${part.day} ${part.hour}:${part.minute}`;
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
  const org = owners[0]!.org;
  await deps.mailer.send({
    to: owners.map((owner) => owner.email),
    ...renderEmail(notice(org, `${deps.origin}${path}`), deps.origin),
  });
}
