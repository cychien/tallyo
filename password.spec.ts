import { describe, expect, test } from "vitest";

import { passwordChecks, passwordProblem } from "./password.js";

describe("passwordProblem", () => {
  test.each([
    ["1234567", "too_short"],
    ["a".repeat(129), "too_long"],
    ["12345678", "needs_mix"],
    ["abcdefghij", "needs_mix"],
    ["密碼就是這個很長的句子", "needs_mix"],
  ])("%s fails the visible rules with %s", (password, problem) => {
    expect(passwordProblem(password)).toBe(problem);
  });

  test.each([
    "password1",
    "Password123!",
    "P@ssw0rd2024",
    "qwerty123",
    "1qaz2wsx",
    "abcd1234",
    "a1234567",
    "x1234567",
    "ab111111",
    "aaaa1111",
    "abcdef!1",
    "zyxwvu12",
    "asdfghjk9",
    "iloveyou520",
    "tallyo2026",
    "!!welcome!!",
  ])("%s is refused as guessable", (password) => {
    expect(passwordProblem(password)).toBe("too_common");
  });

  test("a password holding the person's email name or name is refused", () => {
    const identity = { email: "justin.chen@example.com", name: "Justin Chen" };
    expect(passwordProblem("justin.chen99", identity)).toBe("contains_identity");
    expect(passwordProblem("Chen#2026xyz", identity)).toBe("contains_identity");
    expect(passwordProblem("Tq8#vLm2pz", identity)).toBeNull();
  });

  test("short name parts do not count as identity", () => {
    expect(passwordProblem("li-Tq8#vLm2", { name: "Li Wu" })).toBeNull();
  });

  test.each(["Tq8#vLm2pz", "x7#9!4@2", "Tallyo-river-41", "correct horse battery staple", "我的貓叫Mochi7", "b4nana-split"])("%s is accepted", (password) => {
    expect(passwordProblem(password)).toBeNull();
  });
});

describe("passwordChecks", () => {
  test("reports each visible rule on its own", () => {
    expect(passwordChecks("")).toEqual({ length: false, mix: false });
    expect(passwordChecks("abc1")).toEqual({ length: false, mix: true });
    expect(passwordChecks("abcdefgh")).toEqual({ length: true, mix: false });
    expect(passwordChecks("abcdefg!")).toEqual({ length: true, mix: true });
  });
});
