import type { Database } from "@parlor/data";

import { publicEmbedPayload, publicShare } from "../actions/embeds.js";
import { EDGE_TTL_SECONDS } from "./types.js";

/**
 * The app's public reads behind 分享與嵌入. Only the edge proxies call them (the collect Worker for
 * the embed script, the website Worker for share pages), with `EMBED_TOKEN`, so every visitor's
 * request is answered from a cache shared at the edge and a page's traffic never reaches the app
 * directly (they carry no session, so the app serves them without an account's Durable Object).
 *
 * - `GET /_parlor/tallyo/embeds/:id?path=/x`: the embed's payload as JSON; 404 once revoked.
 * - `GET /_parlor/tallyo/shares/:id`: a share link's site, kind and time as JSON.
 * - `GET /_parlor/tallyo/shares/:id/image`: its card image.
 */
export const EMBED_DATA_ROUTE = "/embeds/:id" as const;
export const SHARE_ROUTE = "/shares/:id" as const;
export const SHARE_IMAGE_ROUTE = "/shares/:id/image" as const;

/** Headers the collect Worker reads to cache an embed answer: seconds to keep it, and whether it differs by page. */
export const EDGE_TTL_HEADER = "x-tallyo-ttl";
export const VARY_PATH_HEADER = "x-tallyo-vary-path";

const IMAGE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAX_PATH_LENGTH = 300;

function segments(request: Request): string[] {
  return new URL(request.url).pathname.split("/").filter(Boolean).map(decodeURIComponent);
}

export async function serveEmbedData(db: Database, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const id = segments(request).at(-1) ?? "";
  const rawPath = url.searchParams.get("path");
  const path = rawPath && rawPath.startsWith("/") && rawPath.length <= MAX_PATH_LENGTH ? rawPath : null;
  const payload = await publicEmbedPayload(db, id, path);
  if (!payload) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  // The edge keeps the answer this long, and per page only for a widget that counts one page.
  const perPage = payload.kind === "online" && payload.options.scope === "page";
  return Response.json(payload, { headers: { "cache-control": "no-store", [EDGE_TTL_HEADER]: String(EDGE_TTL_SECONDS[payload.kind]), ...(perPage ? { [VARY_PATH_HEADER]: "1" } : {}) } });
}

export async function serveShare(db: Database, request: Request): Promise<Response> {
  const parts = segments(request);
  const wantsImage = parts.at(-1) === "image";
  const share = await publicShare(db, (wantsImage ? parts.at(-2) : parts.at(-1)) ?? "");
  if (!share) return Response.json({ error: { code: "not_found" } }, { status: 404 });
  if (!wantsImage) {
    const { image: _image, ...meta } = share;
    return Response.json(meta, { headers: { "cache-control": "no-store" } });
  }
  const parsed = IMAGE.exec(share.image);
  if (!parsed) return new Response(null, { status: 404 });
  const bytes = Uint8Array.from(atob(parsed[2]!), (char) => char.charCodeAt(0));
  return new Response(bytes, { headers: { "content-type": `image/${parsed[1]}`, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
}

/** Constant-time comparison of a request's bearer token with `expected`; false when either is missing. */
export async function bearerMatches(request: Request, expected: string | undefined): Promise<boolean> {
  const presented = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!expected || !presented) return false;
  const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(expected), digest(presented)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}
