import type { Database } from "@parlor/data";
import { inArray } from "drizzle-orm";

import { userPreferences } from "../schema/index.js";
import { cookieLocale, DEFAULT_LOCALE, isLocale, type Locale, requestLocale } from "./index.js";

/** The language a person last used Tallyo in, for what reaches them away from it: emails and push notifications. */
export async function storedLocale(db: Database, userId: string): Promise<Locale> {
  return (await storedLocales(db, [userId])).get(userId) ?? DEFAULT_LOCALE;
}

export async function storedLocales(db: Database, userIds: readonly string[]): Promise<ReadonlyMap<string, Locale>> {
  if (userIds.length === 0) return new Map();
  const rows = await db.select({ userId: userPreferences.userId, locale: userPreferences.locale }).from(userPreferences).where(inArray(userPreferences.userId, [...userIds]));
  return new Map(rows.map((row) => [row.userId, isLocale(row.locale) ? row.locale : DEFAULT_LOCALE]));
}

export async function storeLocale(db: Database, userId: string, locale: Locale): Promise<void> {
  await db
    .insert(userPreferences)
    .values({ userId, scope: `user:${userId}`, locale })
    .onConflictDoUpdate({ target: userPreferences.userId, set: { locale } });
}

/**
 * The language to answer a caller in: their choice on this browser, else the language they last used
 * Tallyo in (an agent's call carries no cookie), else what the request asks for.
 */
export async function callerLocale(db: Database, request: Request | undefined, userId: string | null): Promise<Locale> {
  const chosen = cookieLocale(request?.headers.get("cookie"));
  if (chosen) return chosen;
  const stored = userId ? (await storedLocales(db, [userId])).get(userId) : undefined;
  return stored ?? requestLocale(request);
}
