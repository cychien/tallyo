import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { platform } from "../platform/index.js";
import { orgAvatars, siteAvatars } from "../schema/index.js";
import type { SiteId } from "../tenancy/index.js";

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

function isImageDataUrl(value: string): boolean {
  const match = DATA_URL.exec(value);
  if (!match || match[2]!.length < 16) return false;
  const head = Uint8Array.from(atob(match[2]!.slice(0, 16)), (char) => char.charCodeAt(0));
  return SIGNATURES[match[1]!]!(head);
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
