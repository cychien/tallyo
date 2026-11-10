import type { UserId } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { platform } from "../platform/index.js";
import { orgAvatars, siteAvatars, userAvatars } from "../schema/index.js";
import { formatScope, type OrgId, type SiteId } from "../tenancy/index.js";

/**
 * Avatars of orgs, sites and people. An image arrives as a data URL in an action's input and is
 * stored as one (Parlor has no file storage), but no action answers with it: a list carries each
 * avatar's URL, whose last segment is the image's hash, and the browser loads the image from there
 * once and keeps it, since another image has another URL.
 */

/** The UI sends a 256x256 WebP; the limit leaves room for a PNG or JPEG of that size. */
export const MAX_AVATAR_LENGTH = 100 * 1024;

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

const SIGNATURES: Readonly<Record<string, (bytes: Uint8Array) => boolean>> = {
  png: (bytes) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte),
  jpeg: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  webp: (bytes) => ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP",
};

function ascii(bytes: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...bytes.subarray(from, to));
}

function decode(base64: string) {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function isImageDataUrl(value: string): boolean {
  const match = DATA_URL.exec(value);
  if (!match || match[2]!.length < 16) return false;
  return SIGNATURES[match[1]!]!(decode(match[2]!.slice(0, 16)));
}

/** An avatar to set, or null to remove it. */
export const avatarSchema = z
  .string()
  .max(MAX_AVATAR_LENGTH, `An avatar is at most ${MAX_AVATAR_LENGTH} characters as a data URL; resize it first`)
  .refine(isImageDataUrl, "A data:image/png, image/jpeg or image/webp base64 URL whose bytes are that image")
  .nullable()
  .describe("A base64 data URL of a PNG, JPEG or WebP image (at most 100 KB), or null to remove it");

export async function setOrgAvatar(db: Database, scope: string, image: string | null): Promise<void> {
  if (image === null) {
    await db.delete(orgAvatars).where(eq(orgAvatars.scope, scope));
    return;
  }
  const updatedAt = platform().now();
  await db.insert(orgAvatars).values({ scope, image, updatedAt }).onConflictDoUpdate({ target: orgAvatars.scope, set: { image, updatedAt } });
}

export async function setSiteAvatar(db: Database, scope: string, siteId: SiteId, image: string | null): Promise<void> {
  if (image === null) {
    await db.delete(siteAvatars).where(and(eq(siteAvatars.scope, scope), eq(siteAvatars.siteId, siteId)));
    return;
  }
  const updatedAt = platform().now();
  await db.insert(siteAvatars).values({ scope, siteId, image, updatedAt }).onConflictDoUpdate({ target: siteAvatars.siteId, set: { image, updatedAt } });
}

export async function setUserAvatar(db: Database, userId: string, image: string | null): Promise<void> {
  const scope = formatScope({ kind: "user", userId: userId as UserId });
  if (image === null) {
    await db.delete(userAvatars).where(and(eq(userAvatars.scope, scope), eq(userAvatars.userId, userId)));
    return;
  }
  const updatedAt = platform().now();
  await db.insert(userAvatars).values({ userId, scope, image, updatedAt }).onConflictDoUpdate({ target: userAvatars.userId, set: { image, updatedAt } });
}

export type AvatarOwner = "org" | "site" | "user";

/** Under the app's plugin (platform/routes.ts), which Parlor serves at `/_parlor/tallyo`. */
export const AVATAR_ROUTE = "/avatars/:owner/:id/:hash";
const AVATARS_PATH = "/_parlor/tallyo/avatars";

/** The avatar's URL as a path on the app's origin, from the `hash` column of its row; null without one. */
export function avatarUrl(owner: AvatarOwner, id: string, hash: string | null): string | null {
  return hash === null ? null : `${AVATARS_PATH}/${owner}/${encodeURIComponent(id)}/${hash}`;
}

/** A person's image: the one they uploaded, else the picture their sign-in provider gave. */
export function userImage(userId: string, hash: string | null, providerImage: string | null): string | null {
  return avatarUrl("user", userId, hash) ?? providerImage;
}

async function storedImage(db: Database, owner: string, id: string, hash: string): Promise<string | undefined> {
  if (owner === "org") {
    const scope = formatScope({ kind: "org", orgId: id as OrgId });
    return (await db.select({ image: orgAvatars.image }).from(orgAvatars).where(and(eq(orgAvatars.scope, scope), eq(orgAvatars.hash, hash))).limit(1))[0]?.image;
  }
  if (owner === "site") {
    return (await db.select({ image: siteAvatars.image }).from(siteAvatars).where(and(eq(siteAvatars.siteId, id), eq(siteAvatars.hash, hash))).limit(1))[0]?.image;
  }
  if (owner === "user") {
    return (await db.select({ image: userAvatars.image }).from(userAvatars).where(and(eq(userAvatars.userId, id), eq(userAvatars.hash, hash))).limit(1))[0]?.image;
  }
  return undefined;
}

/**
 * `GET` of an `avatarUrl`. Signed out and outside any scope on purpose: the path holds the image's
 * hash, which only someone the app already showed the avatar to has (a member, or whoever opens an
 * invitation link), and an `<img>` can send neither the org header nor a native shell's token.
 * A replaced or removed avatar's URL answers 404.
 */
export async function serveAvatar(db: Database, request: Request): Promise<Response> {
  const [owner, id, hash] = new URL(request.url).pathname.split("/").slice(-3).map(decodeURIComponent);
  const image = owner && id && hash ? await storedImage(db, owner, id, hash) : undefined;
  const parsed = image ? DATA_URL.exec(image) : null;
  if (!parsed) return new Response(null, { status: 404 });
  return new Response(decode(parsed[2]!), {
    headers: {
      "content-type": `image/${parsed[1]}`,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
}
