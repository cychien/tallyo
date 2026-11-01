import { describe, expect, test } from "vitest";

import { type IdentityStrength, identityLinks, type KnownIdentities, overrideVersion } from "./identity.js";

const AT = new Date("2026-11-01T02:00:00.000Z");

function known(map: Record<string, [string, IdentityStrength]>): KnownIdentities {
  return {
    link: (id) => (map[id] ? { key: map[id][0], strength: map[id][1] } : undefined),
    isPersonKey: (id) => Object.values(map).some(([key]) => key === id),
  };
}

const pairs = (links: ReturnType<typeof identityLinks>) => links.map((l) => [l.id, l.key, l.strength, l.repoint]);

describe("identityLinks (D7, D53)", () => {
  test("identify links the anonymous id to the user", () => {
    expect(pairs(identityLinks({ kind: "identify", anonId: "A", userId: "U", at: AT }, known({})))).toEqual([
      ["A", "U", "user", false],
    ]);
  });

  test("a browser identified as U1 cannot be claimed by U2", () => {
    expect(identityLinks({ kind: "identify", anonId: "A", userId: "U2", at: AT }, known({ A: ["U1", "user"] }))).toEqual([]);
  });

  test("identify of a browser first known by email moves the email person onto the user, re-pointing its members", () => {
    const links = identityLinks({ kind: "identify", anonId: "A", userId: "U", at: AT }, known({ A: ["em_x", "email"], B: ["em_x", "email"] }));
    expect(pairs(links)).toEqual([
      ["A", "U", "user", false],
      ["em_x", "U", "user", true],
    ]);
  });

  test("an unidentified browser sending an email links its anonymous id to the email key", () => {
    expect(
      pairs(identityLinks({ kind: "email", distinctId: "A", anonId: "A", emailKey: "em_x", at: AT }, known({}))),
    ).toEqual([["A", "em_x", "email", false]]);
  });

  test("a second browser with the same email joins the person the email already resolves to (A23)", () => {
    expect(
      pairs(identityLinks({ kind: "email", distinctId: "B", anonId: "B", emailKey: "em_x", at: AT }, known({ em_x: ["U", "user"] }))),
    ).toEqual([["B", "U", "email", false]]);
  });

  test("an identified browser sending an email links the email key to its user", () => {
    expect(
      pairs(identityLinks({ kind: "email", distinctId: "U", anonId: "A", emailKey: "em_x", at: AT }, known({ A: ["U", "user"] }))),
    ).toEqual([["em_x", "U", "user", false]]);
  });

  test("a server event for a known person links the email to that person; for an unknown id the id joins the email", () => {
    expect(
      pairs(identityLinks({ kind: "email", distinctId: "U", anonId: undefined, emailKey: "em_x", at: AT }, known({ A: ["U", "user"] }))),
    ).toEqual([["em_x", "U", "user", false]]);
    expect(
      pairs(identityLinks({ kind: "email", distinctId: "S", anonId: undefined, emailKey: "em_x", at: AT }, known({}))),
    ).toEqual([["S", "em_x", "email", false]]);
  });

  test("a browser already linked by email keeps its first email", () => {
    expect(
      identityLinks({ kind: "email", distinctId: "A", anonId: "A", emailKey: "em_y", at: AT }, known({ A: ["em_x", "email"] })),
    ).toEqual([]);
  });
});

describe("overrideVersion", () => {
  const later = new Date(AT.getTime() + 1000);
  test("within email and user bands the earlier link wins; user beats email; merge beats both and the latest merge wins", () => {
    const v = (at: Date, s: IdentityStrength) => BigInt(overrideVersion(at, s));
    expect(v(AT, "email") > v(later, "email")).toBe(true);
    expect(v(AT, "user") > v(later, "user")).toBe(true);
    expect(v(later, "user") > v(AT, "email")).toBe(true);
    expect(v(AT, "merge") > v(later, "user")).toBe(true);
    expect(v(later, "merge") > v(AT, "merge")).toBe(true);
    expect(v(later, "merge") < 2n ** 64n).toBe(true);
    expect(overrideVersion(AT, "user")).toBe(overrideVersion(new Date(AT), "user"));
  });
});
