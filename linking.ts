import { symmetricDecodeJWT, symmetricEncodeJWT } from "better-auth/crypto";

/**
 * Conditional automatic account linking: Google may join an existing account on its own only when
 * Google vouches for the address and nothing about the account looks freshly changed. Otherwise the
 * person proves the account first (its password or a code sent to the address), then links. No
 * second account is ever made for the same address.
 */
export const LINK_NEEDS_VERIFICATION = "link_needs_verification";

/** Addresses Google itself issues, so its word on them is final. */
const GOOGLE_ISSUED = new Set(["gmail.com", "googlemail.com"]);
const PASSWORD_QUIET_MS = 7 * 86_400_000;
const PENDING_TTL_S = 600;
const PENDING_SALT = "tallyo.pending-google-link";

export interface LinkFacts {
  readonly email: string;
  /** Google's `email_verified`. */
  readonly googleVerified: boolean;
  /** Google Workspace's `hd` claim: the domain the account belongs to, absent for personal accounts. */
  readonly hostedDomain: string | null;
  /** Whether Tallyo has itself seen the address work (an invitation, a password reset, a code). */
  readonly localVerified: boolean;
  /** When the account's password last changed, null without one. */
  readonly passwordChangedAt: Date | null;
  readonly now: Date;
}

export function linksByItself(facts: LinkFacts): boolean {
  const domain = facts.email.split("@")[1]?.toLowerCase() ?? "";
  const googleOwnsAddress = GOOGLE_ISSUED.has(domain) || facts.hostedDomain?.toLowerCase() === domain;
  const quiet = facts.passwordChangedAt === null || facts.now.getTime() - facts.passwordChangedAt.getTime() >= PASSWORD_QUIET_MS;
  return facts.googleVerified && googleOwnsAddress && facts.localVerified && quiet;
}

/** A stopped Google sign-in: the account it found, and the Google identity to join to it once that account proves itself. */
export interface PendingLink {
  readonly userId: string;
  /** Google's `sub`, the identity the person already signed in as; null when Google gave none. */
  readonly googleAccountId: string | null;
  readonly googleVerified: boolean;
}

/** Encrypted and short-lived, carried back to the sign-in page in the error redirect. */
export function pendingLinkToken(link: PendingLink, secret: string): Promise<string> {
  return symmetricEncodeJWT({ uid: link.userId, sub: link.googleAccountId, ev: link.googleVerified }, secret, PENDING_SALT, PENDING_TTL_S);
}

export async function readPendingLink(token: string, secret: string): Promise<PendingLink | null> {
  const payload = await symmetricDecodeJWT<{ uid?: unknown; sub?: unknown; ev?: unknown }>(token, secret, PENDING_SALT).catch(() => null);
  if (typeof payload?.uid !== "string") return null;
  return { userId: payload.uid, googleAccountId: typeof payload.sub === "string" ? payload.sub : null, googleVerified: payload.ev === true };
}
