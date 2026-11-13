import { defineChatUi } from "@parlor/chat";
import { z } from "zod";

const format = z
  .enum(["number", "money", "percent"])
  .default("number")
  .describe("money uses currency; percent takes a fraction, 0.162 for 16.2%.");
const currency = z.string().length(3).default("TWD").describe("The site's currency code, for money.");

/** What the agent may show in 問 Tallyo with `chat_show`; `chat-ui.tsx` draws each one. */
export const chatUi = defineChatUi({
  Card: {
    description:
      "A titled frame around the other components. Put every answer's charts and numbers inside one Card; its title names what they show, such as 營收變化 · 依渠道.",
    props: z.object({ title: z.string().min(1).max(60) }),
    children: true,
  },
  Metrics: {
    description:
      "Two to four headline numbers side by side, each in its own format, with an optional change against the previous period as a fraction (0.28 for +28%).",
    props: z.object({
      items: z
        .array(
          z.object({
            label: z.string().min(1).max(24),
            value: z.number(),
            format,
            change: z.number().optional(),
          }),
        )
        .min(1)
        .max(4),
      currency,
    }),
  },
  ChangeBars: {
    description:
      "How much each group went up or down, as bars either side of zero, largest rise first: revenue change by channel, visitor change by source. Up to 10 rows.",
    props: z.object({
      rows: z
        .array(z.object({ label: z.string().min(1).max(40), value: z.number() }))
        .min(1)
        .max(10),
      format,
      currency,
    }),
  },
});
