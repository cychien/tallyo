import { BanIcon, CheckIcon, PlusIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";

import { cx } from "../lib/cx.js";

export type IconData = IconSvgElement;

/** Icons that read too thin at the shared stroke: a lone plus, check or ban sign is a few short lines. */
const OWN_STROKE = new Map<IconData, number>([
  [BanIcon, 1.9],
  [PlusIcon, 2],
  [CheckIcon, 2.4],
]);

/** Every icon in the app: Hugeicons at the designs' 1.6 stroke (or the icon's own), sized in px, colored by currentColor. */
export function Icon({
  icon,
  size = 16,
  strokeWidth = OWN_STROKE.get(icon) ?? 1.6,
  className,
  label,
}: {
  readonly icon: IconData;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly className?: string | undefined;
  readonly label?: string | undefined;
}) {
  return (
    <HugeiconsIcon
      icon={icon}
      size={size}
      strokeWidth={strokeWidth}
      color="currentColor"
      className={cx("shrink-0", className)}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
    />
  );
}
