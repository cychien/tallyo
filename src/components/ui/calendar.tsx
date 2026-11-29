import { type DateLib, DayPicker } from "@daypicker/react";
import { enUS, zhCN, zhTW } from "@daypicker/react/locale";
import { ArrowLeft01Icon, ArrowRight01Icon, UnfoldMoreIcon } from "@hugeicons/core-free-icons";
import type { ComponentProps, ReactElement } from "react";

import { locale } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

/**
 * coss.com/ui's Calendar (https://coss.com/ui/docs/components/calendar) on the same DayPicker,
 * its tokens mapped to ours: primary → brand, accent → well, muted-foreground → mute-2, ring → focus.
 */
const buttonClassNames =
  "relative flex size-(--cell-size) text-13.5 items-center justify-center rounded-lg text-ink not-in-data-selected:hover:bg-well disabled:pointer-events-none disabled:opacity-64 [&_svg]:pointer-events-none [&_svg]:shrink-0";

export function Calendar({ className, classNames, showOutsideDays = true, components: userComponents, mode = "single", ...props }: ComponentProps<typeof DayPicker>): ReactElement {
  const defaultClassNames = {
    button_next: cx(buttonClassNames, "text-mute"),
    button_previous: cx(buttonClassNames, "text-mute"),
    caption_label: "text-13.5 font-medium flex items-center gap-2 h-full",
    day: "size-(--cell-size) text-13.5 py-px",
    day_button: cx(
      buttonClassNames,
      "tabular-nums in-data-disabled:pointer-events-none in-[.range-middle]:rounded-none in-[.range-end:not(.range-start)]:rounded-s-none in-[.range-start:not(.range-end)]:rounded-e-none in-[.range-middle]:in-data-selected:bg-well in-data-selected:bg-brand in-[.range-middle]:in-data-selected:text-ink in-data-disabled:text-mute-2/72 in-data-outside:text-mute-2/72 in-data-selected:in-data-outside:text-white in-data-selected:text-white in-data-disabled:line-through outline-none in-[[data-selected]:not(.range-middle)]:transition-[border-radius,box-shadow] focus-visible:z-1 focus-visible:shadow-focus",
    ),
    dropdown: "absolute bg-white inset-0 opacity-0",
    dropdown_root:
      "relative has-focus:shadow-focus shadow-field rounded-lg px-[calc(--spacing(3)-1px)] h-8 [&_svg]:pointer-events-none [&_svg]:-me-1",
    dropdowns: "w-full flex items-center text-13.5 justify-center h-(--cell-size) gap-1.5 *:[span]:font-medium",
    hidden: "invisible",
    month: "w-full",
    month_caption: "relative mx-(--cell-size) px-1 mb-1 flex h-(--cell-size) items-center justify-center z-2",
    months: "relative flex flex-col sm:flex-row gap-2",
    nav: "absolute top-0 flex w-full justify-between z-1",
    outside: "text-mute-2 data-selected:bg-well/50 data-selected:text-mute-2",
    range_end: "range-end",
    range_middle: "range-middle",
    range_start: "range-start",
    today:
      "*:after:pointer-events-none *:after:absolute *:after:bottom-1 *:after:start-1/2 *:after:z-1 *:after:size-[3px] *:after:-translate-x-1/2 *:after:rounded-full *:after:bg-brand [&[data-selected]:not(.range-middle)>*]:after:bg-white [&[data-disabled]>*]:after:bg-ink/30",
    week_number: "size-(--cell-size) p-0 text-12 font-medium text-mute-2/72",
    weekday: "size-(--cell-size) p-0 text-12 font-medium text-mute-2/72",
  };
  const mergedClassNames: typeof defaultClassNames = Object.keys(defaultClassNames).reduce(
    (acc, key) => {
      const userClass = classNames?.[key as keyof typeof classNames];
      const baseClass = defaultClassNames[key as keyof typeof defaultClassNames];
      acc[key as keyof typeof defaultClassNames] = userClass ? cx(baseClass, userClass) : baseClass;
      return acc;
    },
    { ...defaultClassNames } as typeof defaultClassNames,
  );

  const defaultComponents = {
    Chevron: ({ className, orientation }: { className?: string; orientation?: "left" | "right" | "up" | "down" }): ReactElement => {
      if (orientation === "left") return <Icon icon={ArrowLeft01Icon} size={16} className={cx(className, "rtl:rotate-180")} />;
      if (orientation === "right") return <Icon icon={ArrowRight01Icon} size={16} className={cx(className, "rtl:rotate-180")} />;
      return <Icon icon={UnfoldMoreIcon} size={16} className={className} />;
    },
  };

  const dayPickerProps = {
    className: cx("w-fit [--cell-size:--spacing(9)]", className),
    classNames: mergedClassNames,
    components: { ...defaultComponents, ...userComponents },
    "data-slot": "calendar",
    formatters: {
      formatMonthDropdown: (month: Date, dateLib: DateLib) => dateLib.format(month, "LLL"),
    } as ComponentProps<typeof DayPicker>["formatters"],
    locale: { "zh-TW": zhTW, "zh-CN": zhCN, en: enUS }[locale],
    mode,
    showOutsideDays,
    ...props,
  };

  return <DayPicker {...(dayPickerProps as ComponentProps<typeof DayPicker>)} />;
}
