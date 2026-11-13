import type { ReactNode } from "react";

import { cx } from "../lib/cx.js";
import { Icon, type IconData } from "./icon.js";

const TONES = {
  neutral: "bg-well text-mute",
  brand: "bg-mist text-brand",
  danger: "bg-danger-soft text-danger",
} as const;

/** One step of a short flow on its own page: an icon, a title, what it means, and what to do. */
export function Step({
  icon,
  visual,
  tone = "neutral",
  title,
  children,
  actions,
}: {
  readonly icon?: IconData | undefined;
  /** In place of the icon, such as the logos of what the step connects. */
  readonly visual?: ReactNode;
  readonly tone?: keyof typeof TONES;
  readonly title: string;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
}) {
  return (
    <>
      {visual ?? (
        <span className={cx("grid size-11 place-items-center rounded-[13px]", TONES[tone])}>
          {icon ? <Icon icon={icon} size={22} /> : null}
        </span>
      )}
      <h1 className="mt-[22px] text-28 leading-[35px] font-semibold tracking-[-0.02em] break-words text-ink">{title}</h1>
      {children ? <div className="mt-2 text-14.5 leading-[23px] text-mute">{children}</div> : null}
      {actions ? <div className="mt-6 grid grid-cols-1 gap-2 min-[400px]:auto-cols-fr min-[400px]:grid-flow-col">{actions}</div> : null}
    </>
  );
}
