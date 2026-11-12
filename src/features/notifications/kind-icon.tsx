import {
  ChampionIcon,
  Flag02Icon,
  Pulse01Icon,
  RepeatIcon,
  ShoppingBag02Icon,
  SparklesIcon,
  Target02Icon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons";

import type { KindId } from "../../../notifications/index.js";
import { Icon, type IconData } from "../../components/icon.js";
import { cx } from "../../lib/cx.js";

const LOOKS: Readonly<Record<KindId, { readonly icon: IconData; readonly className: string }>> = {
  order: { icon: ShoppingBag02Icon, className: "bg-mist text-brand" },
  goal: { icon: Target02Icon, className: "bg-mist text-brand" },
  returning: { icon: RepeatIcon, className: "bg-[#e8ecf2] text-[#4d6178]" },
  newSource: { icon: SparklesIcon, className: "bg-[#fbf0dd] text-warn-mute" },
  firstConversion: { icon: Flag02Icon, className: "bg-[#f3e8ef] text-[#8e4f72]" },
  surge: { icon: Pulse01Icon, className: "bg-[#fbebdd] text-[#b4622d]" },
  record: { icon: ChampionIcon, className: "bg-[#fbf0dd] text-warn-mute" },
  memberJoined: { icon: UserAdd01Icon, className: "bg-well text-mute" },
};

/** A notification kind's tile: its icon on its tint, the same in the bell and in settings. */
export function KindIcon({ kind, size = 34, className }: { readonly kind: KindId; readonly size?: number; readonly className?: string | undefined }) {
  const look = LOOKS[kind];
  return (
    <span className={cx("grid shrink-0 place-items-center", look.className, className)} style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}>
      <Icon icon={look.icon} size={Math.round(size * 0.53)} strokeWidth={1.8} />
    </span>
  );
}
