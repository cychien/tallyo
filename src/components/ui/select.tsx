import { Select as BaseSelect } from "@base-ui/react/select";
import { ArrowDown01Icon, CheckIcon } from "@hugeicons/core-free-icons";
import type { ReactNode } from "react";

import { cx } from "../../lib/cx.js";
import { Icon, type IconData } from "../icon.js";

/** The value of the `action` entry; never handed to `onChange`. */
const ACTION_VALUE = "\u0000select-action";

export interface SelectOption<V extends string> {
  readonly value: V;
  readonly label: ReactNode;
  /** Shown muted after the label, in the list and in the trigger. */
  readonly hint?: ReactNode;
  readonly icon?: IconData | undefined;
  readonly disabled?: boolean;
}

/** A compact picker on a card (指標, 漏斗): the toolbar dropdowns' look at card size. */
export const CHIP_TRIGGER =
  "flex h-7 items-center gap-1.5 rounded-[7px] bg-white pr-2 pl-[9px] text-13 whitespace-nowrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] outline-none hover:bg-sunk focus-visible:shadow-focus data-[popup-open]:shadow-focus [&>svg]:pixel-center";

/**
 * The one dropdown for picking a value. `look="field"` sits in forms (36px, like inputs);
 * `look="toolbar"` is a report toolbar button (32px); `look="chip"` is the small in-card picker.
 */
export function Select<V extends string>({
  value,
  onChange,
  options,
  look = "field",
  label,
  placeholder,
  leading,
  disabled,
  className,
  align = "start",
  renderValue,
  heading,
  action,
}: {
  readonly value: V | null;
  readonly onChange: (value: V) => void;
  readonly options: readonly SelectOption<V>[];
  readonly look?: "field" | "toolbar" | "chip" | "title";
  readonly label: string;
  readonly placeholder?: string;
  readonly leading?: ReactNode;
  readonly disabled?: boolean;
  readonly className?: string | undefined;
  readonly align?: "start" | "end";
  readonly renderValue?: (option: SelectOption<V> | undefined) => ReactNode;
  /** A small label above the options. */
  readonly heading?: string | undefined;
  /** A command under the options, e.g. 新增漏斗 under a funnel picker. */
  readonly action?: { readonly label: string; readonly icon?: IconData | undefined; readonly onSelect: () => void } | undefined;
}) {
  const selected = options.find((option) => option.value === value);
  return (
    <BaseSelect.Root<V>
      value={value}
      onValueChange={(next) => {
        if (next === ACTION_VALUE) action?.onSelect();
        else if (next !== null) onChange(next);
      }}
      disabled={disabled}
    >
      <BaseSelect.Trigger
        aria-label={label}
        className={cx(
          "group flex min-w-0 items-center gap-2 whitespace-nowrap text-left outline-none transition-shadow focus-visible:shadow-focus data-[popup-open]:shadow-focus disabled:opacity-50",
          look === "field" && "h-9 rounded-field bg-white px-3 text-13.5 text-ink shadow-field",
          look === "toolbar" && "h-8 rounded-md bg-white pr-[9px] pl-2.5 text-13 text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)]",
          look === "chip" && CHIP_TRIGGER,
          look === "title" && "h-10 gap-2 rounded-lg bg-white px-3 text-17 font-medium text-brand shadow-[inset_0_0_0_1px_var(--color-line-3)] hover:bg-well",
          className,
        )}
      >
        {leading}
        {selected?.icon ? <Icon icon={selected.icon} size={15} className="pixel-center text-mute-2" /> : null}
        <span className={cx("min-w-0 truncate", !selected && "text-faint")}>
          {renderValue ? renderValue(selected) : selected ? (
            <>
              {selected.label}
              {selected.hint && look !== "chip" ? <span className="ml-2 text-12.5 text-mute-2">{selected.hint}</span> : null}
            </>
          ) : (
            placeholder ?? label
          )}
        </span>
        <Icon icon={ArrowDown01Icon} size={look === "chip" ? 13 : 14} className={cx("ml-auto text-faint", look === "title" && "text-mute-2")} />
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Backdrop data-sheet-backdrop="" />
        <BaseSelect.Positioner data-sheet-positioner="" sideOffset={6} align={align} alignItemWithTrigger={false} className="z-50 outline-none">
          <BaseSelect.Popup data-sheet="" className="max-h-[min(var(--available-height),360px)] min-w-[max(var(--anchor-width),180px)] origin-[var(--transform-origin)] overflow-y-auto rounded-xl bg-white p-1.5 shadow-pop outline-none transition-[opacity,scale] duration-100 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0">
            {heading ? <div className="px-2 pt-1.5 pb-1 text-12 text-faint">{heading}</div> : null}
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className="flex h-[30px] items-center gap-[7px] rounded-[7px] px-2 text-13 text-ink-2 outline-none select-none data-disabled:opacity-40 data-highlighted:bg-well data-selected:font-medium data-selected:text-ink"
                >
                  {option.icon ? <Icon icon={option.icon} size={15} className="pixel-center text-mute-2" /> : null}
                  <BaseSelect.ItemText className="min-w-0 truncate">{option.label}</BaseSelect.ItemText>
                  {option.hint ? <span className="truncate text-12.5 font-normal text-mute-2">{option.hint}</span> : null}
                  <BaseSelect.ItemIndicator className="ml-auto pl-2 text-brand">
                    <Icon icon={CheckIcon} size={13} />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
              {action ? (
                <>
                  <BaseSelect.Separator className="mx-0.5 my-[5px] h-px bg-line-2" />
                  <BaseSelect.Item
                    value={ACTION_VALUE as V}
                    className="flex h-8 items-center gap-[7px] rounded-[7px] px-2 text-13 font-medium text-brand outline-none select-none data-highlighted:bg-well"
                  >
                    {action.icon ? <Icon icon={action.icon} size={13} className="pixel-center" /> : null}
                    <BaseSelect.ItemText>{action.label}</BaseSelect.ItemText>
                  </BaseSelect.Item>
                </>
              ) : null}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}
