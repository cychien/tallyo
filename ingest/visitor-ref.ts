/**
 * The visitor a checkout carries to the order: `<anonymous id>_<session id>`, which t.js puts on a
 * payment platform's checkout link (Polar's `reference_id`) and the platform hands back with the
 * order. Underscores, so platforms that allow only `[A-Za-z0-9_-]` in a reference keep it whole;
 * the `tly_<public key>` cookie's `<anonymous id>.<session id>` is read too, for checkouts a site's
 * server creates.
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const REF = new RegExp(`^(${UUID})(?:[_.](${UUID}))?$`, "i");

export interface VisitorRef {
  readonly anonId: string;
  readonly sessionId?: string;
}

export function formatVisitorRef(ref: VisitorRef): string {
  return ref.sessionId ? `${ref.anonId}_${ref.sessionId}` : ref.anonId;
}

export function parseVisitorRef(text: unknown): VisitorRef | undefined {
  if (typeof text !== "string") return undefined;
  const match = REF.exec(text.trim());
  if (!match) return undefined;
  return match[2] ? { anonId: match[1]!.toLowerCase(), sessionId: match[2].toLowerCase() } : { anonId: match[1]!.toLowerCase() };
}
