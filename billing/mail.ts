import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";

import { DEFAULT_LOCALE, type Locale } from "../i18n/index.js";
import { storedLocales } from "../i18n/preferences.js";
import { type Email, renderEmail } from "../platform/email.js";
import type { Mailer } from "../platform/mailer.js";
import { memberships, orgs, user } from "../schema/index.js";

/** An email to an org's owners, from the org's name, the link its button leads to and the language it is written in. */
export type Notice = (org: string, link: string, locale: Locale) => Email;

const TAIPEI = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** "2026/11/24 16:20" in Taiwan, where Tallyo's customers read their mail. */
export function taipei(at: Date): string {
  const part = Object.fromEntries(TAIPEI.formatToParts(at).map(({ type, value }) => [type, value]));
  return `${part.year}/${part.month}/${part.day} ${part.hour}:${part.minute}`;
}

export function ownersOf(db: Database, scope: string) {
  return db
    .select({ userId: user.id, email: user.email, org: orgs.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .innerJoin(orgs, eq(orgs.scope, memberships.scope))
    .where(and(eq(memberships.scope, scope), eq(memberships.role, "owner")));
}

/** The org's owners' addresses by the language each reads Tallyo in. */
export async function ownersByLocale(db: Database, scope: string): Promise<{ readonly org: string; readonly groups: ReadonlyMap<Locale, readonly string[]> } | null> {
  const owners = await ownersOf(db, scope);
  if (owners.length === 0) return null;
  const locales = await storedLocales(db, owners.map((owner) => owner.userId));
  const groups = new Map<Locale, string[]>();
  for (const owner of owners) {
    const locale = locales.get(owner.userId) ?? DEFAULT_LOCALE;
    groups.set(locale, [...(groups.get(locale) ?? []), owner.email]);
  }
  return { org: owners[0]!.org, groups };
}

/** One email to every owner of the org in their language, with a link to `path` (the billing page unless said otherwise). */
export async function notifyOwners(
  deps: { readonly db: Database; readonly mailer: Mailer; readonly origin: string },
  scope: string,
  notice: Notice,
  path = "/billing",
): Promise<void> {
  const owners = await ownersByLocale(deps.db, scope);
  if (!owners) return;
  for (const [locale, to] of owners.groups) {
    await deps.mailer.send({ to: [...to], ...renderEmail(notice(owners.org, `${deps.origin}${path}`, locale), deps.origin) });
  }
}
