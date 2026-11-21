import { describe, expect, test } from "vitest";

import { teachableHeadCode, teachableOrder, teachablePurchaseCode } from "./teachable.js";

describe("Teachable", () => {
  const transaction = { id: 9, user_id: 3, created_at: "2026-11-20T10:00:00Z", purchased_at: "2026-11-20T10:00:05Z", final_price: 49900, currency: "usd", status: "paid", sale_id: 4 };

  test("a paid transaction is the student's order; an unpaid one is none", () => {
    expect(teachableOrder(transaction, "s@school.test")).toMatchObject({
      orderId: "9",
      amount: 499,
      currency: "USD",
      paidAt: new Date("2026-11-20T10:00:05Z"),
      siteUserId: "teachable:3",
      email: "s@school.test",
      properties: { sale_id: 4 },
    });
    expect(teachableOrder({ ...transaction, status: null }, undefined)).toBeUndefined();
  });

  test("the head code is the site's snippet, then the signed-in student's id for identify", () => {
    const code = teachableHeadCode('<script defer src="https://t.test/t.js" data-site="pk_x"></script>');
    expect(code.startsWith('<script defer src="https://t.test/t.js" data-site="pk_x"></script>\n<script>')).toBe(true);
    expect(code).toContain('var id = "{{ current_user.id }}";');
  });

  test("below Growth, the head code records each dataLayer purchase once, in the school's currency when Teachable names none", () => {
    const code = teachablePurchaseCode('<script defer src="https://t.test/t.js" data-site="pk_x"></script>', "TWD");
    const revenue: unknown[] = [];
    const listeners: (() => void)[] = [];
    const window = { dataLayer: [{ event: "purchase", ecommerce: { transaction_id: "tok1", value: "1990" } }] as unknown[], tallyo: { revenue: (order: unknown) => revenue.push(order) } };
    const document = { addEventListener: (_type: string, listener: () => void) => listeners.push(listener) };
    new Function("window", "document", code.split("<script>")[1]!.split("</script>")[0]!)(window, document);
    listeners.forEach((listener) => listener());
    window.dataLayer.push({ event: "purchase", ecommerce: { transaction_id: "tok1", value: 1990 } }, { event: "purchase", ecommerce: { transaction_id: "tok2", value: 49, currency: "USD" } }, { event: "page_view" });
    expect(revenue).toEqual([
      { orderId: "teachable_tok1", amount: 1990, currency: "TWD" },
      { orderId: "teachable_tok2", amount: 49, currency: "USD" },
    ]);
  });
});
