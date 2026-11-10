import { File01Icon, FlashIcon } from "@hugeicons/core-free-icons";

import type { Matcher } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { cx } from "../../lib/cx.js";
import { describeConditionsText, describeMatcherText } from "../../matcher-text.js";

/**
 * What a goal or funnel step matches, as an icon and its words: ⚡ add_to_cart, 📄 /faq/shipping*,
 * then any property conditions. `size="md"` is the events table's name cell.
 */
export function MatcherLabel({ matcher, size = "sm", className }: { readonly matcher: Matcher; readonly size?: "sm" | "md"; readonly className?: string | undefined }) {
  const conditions = describeConditionsText(matcher);
  return (
    <span
      title={describeMatcherText(matcher)}
      className={cx("flex min-w-0 items-center gap-[3px]", size === "md" ? "text-13 text-ink-2" : "text-11.5 text-mute-2", className)}
    >
      <EventIcon kind={matcher.kind} size={size === "md" ? 13 : 12} />
      <span className="min-w-0 truncate">
        {matcher.kind === "event" ? matcher.event : matcher.path}
        {conditions ? <span className="text-faint">，{conditions}</span> : null}
      </span>
    </span>
  );
}

export function EventIcon({ kind, size = 12, className }: { readonly kind: Matcher["kind"]; readonly size?: number; readonly className?: string | undefined }) {
  return <Icon icon={kind === "event" ? FlashIcon : File01Icon} size={size} className={cx("text-faint", className)} />;
}
