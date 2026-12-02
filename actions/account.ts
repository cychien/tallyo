import { SESSIONS_TAG } from "@parlor/auth";
import { ActionError, type ActionContext } from "@parlor/core";
import type { Database } from "@parlor/data";
import { isAPIError } from "better-auth/api";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { authApi, authSecret, googleCredentials, joinGoogleIdentity } from "../auth.js";
import { avatarSchema, setUserAvatar, userImage } from "../avatars/index.js";
import { NAMED_RANGES, type NamedRange } from "../analytics/index.js";
import { isLocale, type Locale, LOCALES } from "../i18n/index.js";
import { callerLocale, storeLocale } from "../i18n/preferences.js";
import { readPendingLink } from "../linking.js";
import { PASSWORD_ERROR_CODES, PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from "../password.js";
import { platform } from "../platform/index.js";
import { account, user, userAvatars, userPreferences } from "../schema/index.js";
import { callerOf } from "../tenancy/index.js";
import { publicAction, userAction } from "./define.js";

export interface Profile {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  /**
   * The image's URL: the upload (a path on the app's origin that changes with the image), else the
   * picture Google sign-in gave; null without one.
   */
  readonly image: string | null;
  readonly createdAt: string;
  /** False for an account that signs in only with Google: it sets a password rather than changing one. */
  readonly hasPassword: boolean;
  /** The language Tallyo last ran in for this person, which their emails and push notifications use; null before the app first reports it. */
  readonly locale: Locale | null;
  /** The named range site pages open on, the one last picked; null before the first pick. */
  readonly range: NamedRange | null;
}

function personOf(ctx: ActionContext): string {
  const caller = callerOf(ctx.principal);
  if (caller.kind === "member") return caller.userId;
  if (caller.kind === "key") throw new ActionError("forbidden", "An API key has no profile; it acts for its organization.");
  throw new ActionError("unauthenticated", "Sign in first.");
}

async function profileOf(db: Database, userId: string): Promise<Profile> {
  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email, providerImage: user.image, avatarHash: userAvatars.hash, createdAt: user.createdAt, locale: userPreferences.locale, range: userPreferences.range })
    .from(user)
    .leftJoin(userAvatars, eq(userAvatars.userId, user.id))
    .leftJoin(userPreferences, eq(userPreferences.userId, user.id))
    .where(eq(user.id, userId))
    .limit(1);
  if (!row) throw new ActionError("not_found", "No such account.");
  const [credential] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
    .limit(1);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    image: userImage(row.id, row.avatarHash, row.providerImage),
    createdAt: row.createdAt.toISOString(),
    hasPassword: credential !== undefined,
    locale: isLocale(row.locale) ? row.locale : null,
    range: (NAMED_RANGES as readonly (string | null)[]).includes(row.range) ? (row.range as NamedRange) : null,
  };
}

function passwordFailure(error: unknown): never {
  const message = isAPIError(error) ? PASSWORD_ERRORS[String(error.body?.code)] : undefined;
  if (message) throw new ActionError("invalid_input", message);
  throw error;
}

const PASSWORD_ERRORS: Readonly<Record<string, string>> = {
  INVALID_PASSWORD: "The current password is incorrect.",
  PASSWORD_ALREADY_SET: "This account already has a password; change it with the current one.",
  CREDENTIAL_ACCOUNT_NOT_FOUND: "This account signs in with Google and has no password to change.",
  PASSWORD_TOO_SHORT: "The new password is too short.",
  PASSWORD_TOO_LONG: "The new password is too long.",
  PASSWORD_NEEDS_MIX: "The new password needs letters and a number or symbol.",
  PASSWORD_CONTAINS_IDENTITY: "The new password must not contain your name or email.",
  PASSWORD_TOO_COMMON: "The new password is too common or easy to guess.",
};

export const accountActions = {
  authOptions: publicAction({
    description: "The ways to sign in to this deployment, for the sign-in page.",
    input: z.object({}),
    run: (): { readonly google: boolean } => ({ google: googleCredentials() !== undefined }),
  }),

  pendingGoogleLink: publicAction({
    description:
      "The account a Google sign-in stopped at because Google may not join it by itself (linking.ts): its name, email, " +
      "avatar and whether it has a password, so the sign-in page can ask it to prove itself before linking Google. " +
      "`token` is the sign-in page's error_description; it lasts 10 minutes.",
    input: z.object({ token: z.string().min(1).max(4096) }),
    reads: [user, userAvatars],
    run: async ({ token }, ctx): Promise<{ readonly email: string; readonly name: string; readonly image: string | null; readonly hasPassword: boolean; readonly joinsDirectly: boolean }> => {
      const link = await readPendingLink(token, await authSecret());
      if (!link) throw new ActionError("not_found", "This sign-in has expired; continue with Google again.");
      const { email, name, image, hasPassword } = await profileOf(ctx.db, link.userId);
      return { email, name, image, hasPassword, joinsDirectly: link.googleAccountId !== null };
    },
  }),

  // No `writes`: Better Auth's adapter writes through its own connection.
  linkPendingGoogle: userAction({
    description:
      "After the account a stopped Google sign-in found has proved itself (signed in with its password or a mailed code), " +
      "joins that Google identity to it, so the person need not sign in with Google again. `token` is pendingGoogleLink's. " +
      "Only the account the token names, signed in, can do it.",
    input: z.object({ token: z.string().min(1).max(4096) }),
    run: async ({ token }, ctx): Promise<{ readonly linked: true }> => {
      const link = await readPendingLink(token, await authSecret());
      if (!link?.googleAccountId) throw new ActionError("not_found", "This sign-in has expired; continue with Google again.");
      if (personOf(ctx) !== link.userId) throw new ActionError("forbidden", "Sign in as the account this Google sign-in found first.");
      if (!(await joinGoogleIdentity(link.userId, link.googleAccountId, link.googleVerified))) {
        throw new ActionError("invalid_input", "This Google account is already linked to another Tallyo account.");
      }
      return { linked: true };
    },
  }),

  getProfile: userAction({
    description:
      "Your own account: name, email, the avatar image's URL, when you joined, the language Tallyo uses for your emails and notifications, " +
      "and the range your site pages open on.",
    input: z.object({}),
    reads: [user, userAvatars, userPreferences],
    run: (_input, ctx): Promise<Profile> => profileOf(ctx.db, personOf(ctx)),
  }),

  updateProfile: userAction({
    description:
      "Change your display name, avatar image or language. Other members see the name and avatar in the member list; " +
      "the language (zh-TW or en) is what your emails and push notifications are written in.",
    input: z.object({ name: z.string().trim().min(1).max(80).optional(), image: avatarSchema.optional(), locale: z.enum(LOCALES).optional() }),
    writes: [user, userAvatars, userPreferences],
    notifies: "account",
    run: async ({ name, image, locale }, ctx): Promise<Profile> => {
      const userId = personOf(ctx);
      if (locale !== undefined) await storeLocale(ctx.db, userId, locale);
      if (image !== undefined) await setUserAvatar(ctx.db, userId, image);
      if (name !== undefined || image !== undefined) {
        // An upload or a removal also drops the sign-in provider's picture, so removing leaves no image.
        await ctx.db
          .update(user)
          .set({ ...(name !== undefined ? { name } : {}), ...(image !== undefined ? { image: null } : {}), updatedAt: platform().now() })
          .where(eq(user.id, userId));
      }
      return profileOf(ctx.db, userId);
    },
  }),

  setDefaultRange: userAction({
    description:
      "Keep the range your site pages open on, in every browser and device: today, yesterday, 7d, 30d, 90d, this_month, last_month, 12mo or all_time. " +
      "Picking a named range in the app keeps it; picked dates are never kept.",
    input: z.object({ range: z.enum(NAMED_RANGES) }),
    writes: [userPreferences],
    run: async ({ range }, ctx): Promise<{ readonly range: NamedRange }> => {
      const userId = personOf(ctx);
      await ctx.db
        .insert(userPreferences)
        .values({ userId, scope: `user:${userId}`, locale: await callerLocale(ctx.db, ctx.request, userId), range })
        .onConflictDoUpdate({ target: userPreferences.userId, set: { range } });
      return { range };
    },
  }),

  // No `writes`: Better Auth writes through its own connection, so this must not hold an action transaction.
  changePassword: userAction({
    description:
      "Change your password, given the current one. The new one needs at least 8 characters with letters and a number " +
      "or symbol, and must not be common, a keyboard or alphabet run, or contain your name or email. With " +
      "revokeOtherSessions, every other browser and device signed in to your account is signed out; this one stays " +
      "signed in. Only in the app, signed in with a password.",
    input: z.object({
      currentPassword: z.string().min(1).max(128),
      newPassword: z.string().min(PASSWORD_MIN, `The new password needs at least ${PASSWORD_MIN} characters`).max(PASSWORD_MAX),
      revokeOtherSessions: z.boolean().default(false),
    }),
    run: async ({ currentPassword, newPassword, revokeOtherSessions }, ctx): Promise<{ readonly otherSessionsRevoked: boolean }> => {
      if (ctx.principal.kind !== "user" || !ctx.request) {
        throw new ActionError("forbidden", "Only you can change your password, in the app while signed in.");
      }
      const headers = ctx.request.headers;
      try {
        await authApi().changePassword({ body: { currentPassword, newPassword }, headers });
        if (revokeOtherSessions) await authApi().revokeOtherSessions({ headers });
      } catch (error) {
        passwordFailure(error);
      }
      if (revokeOtherSessions) await platform().announce(ctx.scope, [[SESSIONS_TAG]]);
      return { otherSessionsRevoked: revokeOtherSessions };
    },
  }),

  // No `writes`, as changePassword: Better Auth writes through its own connection.
  setPassword: userAction({
    description:
      "Add a password to an account that signs in only with Google, so it can also sign in with its email. The " +
      "password follows changePassword's rules. An account that already has one changes it with changePassword. " +
      "Only in the app, signed in.",
    input: z.object({
      newPassword: z.string().min(PASSWORD_MIN, `The new password needs at least ${PASSWORD_MIN} characters`).max(PASSWORD_MAX),
    }),
    run: async ({ newPassword }, ctx): Promise<{ readonly hasPassword: true }> => {
      if (ctx.principal.kind !== "user" || !ctx.request) {
        throw new ActionError("forbidden", "Only you can set your password, in the app while signed in.");
      }
      // Better Auth's server-only endpoint has no path, so auth.ts's policy hook never sees it.
      const { email, name } = await profileOf(ctx.db, personOf(ctx));
      const problem = passwordProblem(newPassword, { email, name });
      if (problem) throw new ActionError("invalid_input", PASSWORD_ERRORS[PASSWORD_ERROR_CODES[problem]]!);
      try {
        await authApi().setPassword({ body: { newPassword }, headers: ctx.request.headers });
      } catch (error) {
        passwordFailure(error);
      }
      return { hasPassword: true };
    },
  }),
};
