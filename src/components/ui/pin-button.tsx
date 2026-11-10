import { Pin02Icon } from "@hugeicons/core-free-icons";
import type { ComponentPropsWithRef } from "react";

import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

/** A bare pin that only changes color on hover: solid green when pinned. `readOnly` shows the state without acting. */
export function PinButton({
  pinned,
  readOnly = false,
  iconSize = 14,
  className,
  ...props
}: Omit<ComponentPropsWithRef<"button">, "children"> & { readonly pinned: boolean; readonly readOnly?: boolean; readonly iconSize?: number }) {
  return (
    <button
      type="button"
      aria-pressed={pinned}
      aria-disabled={readOnly || undefined}
      {...props}
      onClick={readOnly ? undefined : props.onClick}
      className={cx(
        "grid shrink-0 place-items-center rounded-md outline-none transition-colors focus-visible:shadow-focus",
        pinned ? "text-brand [&_path]:fill-brand" : "text-ghost",
        readOnly ? "cursor-default" : pinned ? "hover:text-brand-ink hover:[&_path]:fill-brand-ink" : "hover:text-brand",
        className,
      )}
    >
      <Icon icon={Pin02Icon} size={iconSize} />
    </button>
  );
}
