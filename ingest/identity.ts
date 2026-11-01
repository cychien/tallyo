/**
 * Identity rules (D7, D35, D53), shared by the pipeline and the reference oracle.
 *
 * A person is keyed by a string, its *person key*: a user id (`identify`), else an email key
 * (`em_<sha256>`, D53), else the anonymous id itself. ClickHouse stores
 * `person_id = cityHash64(person_key)` and `distinct_id_hash = cityHash64(distinct_id)`, so an
 * unmerged distinct id's person id equals its distinct_id_hash. First-touch resolution relies on
 * that invariant.
 *
 * Invariant: every override target is terminal (maps nowhere), so there are no chains. Linking an
 * id onward therefore re-points the ids that were mapped to it (`repoint`), in the same consumer
 * batch. Two signals create links:
 * - identify(userId) on a browser with anonymous id A: link A -> userId, strength `user`. If A was
 *   keyed by an email key E, also link E -> userId (the visitor's guest purchases join the account).
 * - an event carrying an email hash, key E: an unidentified browser links its anonymous id A -> E,
 *   strength `email`, so a phone and a laptop that bought with the same address are one person
 *   without any identify call (A23); an identified browser, or a server event whose distinct id is
 *   already a person, links E -> that person instead.
 *
 * Within a strength the first link of an id wins: a browser identified as U1 cannot later be
 * claimed by U2 (the script resets to a new anonymous id on logout, so this only arises from
 * misuse), mirroring PostHog. A `user` link beats an `email` link of the same id, so a visitor
 * first known by email and later by a user id becomes that user. Re-pointed ids carry the
 * strength `merge`, latest wins.
 */
export type IdentityStrength = "email" | "user" | "merge";

/**
 * ReplacingMergeTree keeps the highest version. The strength picks a band (email < user < merge);
 * inside the email and user bands the time is inverted so the earliest link wins, inside the
 * merge band it is not, so the latest re-point wins. Replays of the same link write the same
 * version (idempotent).
 */
export function overrideVersion(linkedAt: Date, strength: IdentityStrength): string {
  // TODO: const band = { email: 1n, user: 2n, merge: 3n }[strength]; const t = BigInt(linkedAt.getTime())
  // String(band * 2n ** 61n + (strength === "merge" ? t : 2n ** 61n - 1n - t)), a UInt64 as JSONEachRow sends it
  void linkedAt;
  void strength;
  throw new Error("not implemented");
}

/** The person key an event is stamped with at ingest; the squash corrects it later if needed. */
export function personKeyAtIngest(
  distinctId: string,
  knownOverrides: ReadonlyMap<string, string>,
): string {
  return knownOverrides.get(distinctId) ?? distinctId;
}

/** What one event says about identity. */
export type IdentitySignal =
  | { readonly kind: "identify"; readonly anonId: string; readonly userId: string; readonly at: Date }
  | {
      readonly kind: "email";
      /** The event's distinct id: the browser's anonymous id, a user id, or a server event's id. */
      readonly distinctId: string;
      /** The sending browser's anonymous id: always on browser events, optional on server events. */
      readonly anonId: string | undefined;
      readonly emailKey: string;
      readonly at: Date;
    };

/** The map as the consumer knows it for this batch: the stored overrides plus earlier links in the batch. */
export interface KnownIdentities {
  /** The id's current target and the strength it was linked with; undefined when unmapped. */
  link(id: string): { readonly key: string; readonly strength: IdentityStrength } | undefined;
  /** Some id maps to this one: it is a person key with members. */
  isPersonKey(id: string): boolean;
}

export interface IdentityLink {
  readonly id: string;
  /** Always terminal: the target's own key when the target is mapped. */
  readonly key: string;
  readonly strength: IdentityStrength;
  readonly at: Date;
  /** Re-point every id currently mapped to `id` onto `key` (strength `merge`), keeping targets terminal. */
  readonly repoint: boolean;
}

/**
 * The links one signal adds, in order, applying the rules above. A link is skipped when the id
 * equals its resolved target, or the id is already linked with an equal or stronger strength.
 */
export function identityLinks(signal: IdentitySignal, known: KnownIdentities): readonly IdentityLink[] {
  // TODO:
  // resolve(id) = known.link(id)?.key ?? id
  // identify: target = resolve(userId); link(anonId -> target, user);
  //           prior = known.link(anonId); prior?.strength === "email" -> also link(prior.key -> target, user)
  // email:    target = resolve(emailKey)
  //           anonId && distinctId === anonId                -> link(anonId -> target, email)
  //           else holder = resolve(distinctId)              -> link(emailKey -> holder, user) when
  //             distinctId !== anonId (an identified browser) or known.isPersonKey(holder);
  //             otherwise link(distinctId -> target, email)
  // every link: repoint = known.isPersonKey(id)
  void signal;
  void known;
  throw new Error("not implemented");
}
