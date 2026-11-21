import { describe, expect, test } from "vitest";

import { formatVisitorRef, parseVisitorRef } from "./visitor-ref.js";

const ANON = "0190f1c2-aaaa-7000-8000-000000000001";
const SESSION = "0190f1c2-bbbb-7000-8000-000000000002";

describe("visitor references", () => {
  test("round-trip with and without a session", () => {
    expect(parseVisitorRef(formatVisitorRef({ anonId: ANON, sessionId: SESSION }))).toEqual({ anonId: ANON, sessionId: SESSION });
    expect(parseVisitorRef(formatVisitorRef({ anonId: ANON }))).toEqual({ anonId: ANON });
  });

  test("the tly_ cookie's value is read too, case-insensitively", () => {
    expect(parseVisitorRef(`${ANON.toUpperCase()}.${SESSION}`)).toEqual({ anonId: ANON, sessionId: SESSION });
  });

  test.each([undefined, 42, "", "order-77", `${ANON}_not-a-session`, `${ANON}_${SESSION}_extra`])("%j is no visitor", (value) => {
    expect(parseVisitorRef(value)).toBeUndefined();
  });
});
