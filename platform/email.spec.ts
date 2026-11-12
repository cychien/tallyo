import { describe, expect, test } from "vitest";

import { bold, button, paragraph, renderEmail } from "./email.js";

const email = {
  subject: "Tallyo：<b>Shop</b> 的試用即將結束",
  preview: "選擇方案就不會中斷。",
  heading: `<script>alert("x")</script> 的試用即將結束`,
  blocks: [
    paragraph(bold(`"Shop" & Co`), " 的試用將在 ", bold("2026/11/10 00:00"), " 結束。"),
    { code: "482913" },
    { facts: [["網站", "露營館、選物誌"]] as const },
    button("選擇方案", "https://app.gettallyo.com/billing?a=1&b=2"),
  ],
};

describe("renderEmail", () => {
  test("the text part carries the same content, the button as its link, and the footer", () => {
    expect(renderEmail(email, "https://app.gettallyo.com").text).toBe(
      `<script>alert("x")</script> 的試用即將結束\n\n` +
        `"Shop" & Co 的試用將在 2026/11/10 00:00 結束。\n\n` +
        "482913\n\n" +
        "網站：露營館、選物誌\n\n" +
        "選擇方案：https://app.gettallyo.com/billing?a=1&b=2\n\n" +
        "--\nTallyo · https://app.gettallyo.com\n",
    );
  });

  test("the HTML part escapes every value, links the button, and shows the head mark from the app", () => {
    const { html, subject } = renderEmail(email, "https://app.gettallyo.com");
    expect(subject).toBe("Tallyo：<b>Shop</b> 的試用即將結束");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; 的試用即將結束");
    expect(html).toContain("&quot;Shop&quot; &amp; Co");
    expect(html).toContain("<title>Tallyo：&lt;b&gt;Shop&lt;/b&gt; 的試用即將結束</title>");
    expect(html).toContain(`href="https://app.gettallyo.com/billing?a=1&amp;b=2"`);
    expect(html).toContain(`src="https://app.gettallyo.com/brand/mark-192.png"`);
    expect(html).toContain("選擇方案就不會中斷。");
  });
});
