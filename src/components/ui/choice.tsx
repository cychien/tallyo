import { Checkbox as BaseCheckbox } from "@base-ui/react/checkbox";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup as BaseRadioGroup } from "@base-ui/react/radio-group";
import { Switch as BaseSwitch } from "@base-ui/react/switch";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { CheckIcon } from "@hugeicons/core-free-icons";
import type { CSSProperties, ReactNode } from "react";

import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

/**
 * A segmented control: one value of a few. `size="sm"` is the in-card tab strip (渠道 / 來源網域),
 * `md` the toolbar filter (全部 / 已釘選).
 */
export function Segmented<V extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
  className,
}: {
  readonly value: V;
  readonly onChange: (value: V) => void;
  readonly options: readonly { readonly value: V; readonly label: ReactNode }[];
  readonly label: string;
  readonly size?: "sm" | "md";
  readonly className?: string | undefined;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0] as V | undefined;
        if (picked !== undefined) onChange(picked);
      }}
      className={cx("flex w-fit max-w-full shrink-0 overflow-x-auto rounded-[9px] bg-well-2 p-0.5 text-mute", size === "sm" ? "text-12" : "text-12.5", className)}
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          className={cx(
            "grid shrink-0 place-items-center rounded-[7px] whitespace-nowrap transition-colors outline-none hover:text-ink focus-visible:shadow-focus data-pressed:bg-white data-pressed:font-medium data-pressed:text-ink data-pressed:shadow-seg",
            size === "sm" ? "h-6 px-2" : "h-7 px-2.5",
          )}
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/**
 * A checkbox. `color` tints it when checked: a source row picked for the trend takes its line's
 * color (B2, B4), everything else uses the brand green.
 */
export function Checkbox({
  checked,
  onChange,
  label,
  color,
  disabled,
  className,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label?: string | undefined;
  readonly color?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <BaseCheckbox.Root
      checked={checked}
      onCheckedChange={(next) => onChange(next)}
      disabled={disabled}
      aria-label={label}
      style={color ? ({ "--check": color } as CSSProperties) : undefined}
      className={cx(
        "grid size-4 shrink-0 place-items-center rounded-[4px] bg-white shadow-[inset_0_0_0_1.5px_#cfcac0] outline-none transition-colors focus-visible:shadow-focus disabled:opacity-40 data-disabled:cursor-not-allowed data-disabled:opacity-40 data-checked:bg-[var(--check,var(--color-brand))] data-checked:shadow-none",
        className,
      )}
    >
      <BaseCheckbox.Indicator className="grid text-white">
        <Icon icon={CheckIcon} size={11} strokeWidth={2.6} className="pixel-center" />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}

/** A checkbox with its text, the whole row clickable. */
export function CheckboxField({
  checked,
  onChange,
  children,
  description,
  disabled,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly children: ReactNode;
  readonly description?: ReactNode;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <label className={cx("flex cursor-pointer items-start gap-2.5 text-13 leading-[20px] text-ink-2", disabled && "cursor-not-allowed opacity-50")}>
      <Checkbox checked={checked} onChange={onChange} disabled={disabled} className="mt-[2px]" />
      <span>
        {children}
        {description ? <span className="block text-12 text-mute-2">{description}</span> : null}
      </span>
    </label>
  );
}

export function RadioGroup<V extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  readonly value: V;
  readonly onChange: (value: V) => void;
  readonly options: readonly { readonly value: V; readonly label: ReactNode }[];
  readonly label: string;
  readonly className?: string | undefined;
}) {
  return (
    <BaseRadioGroup aria-label={label} value={value} onValueChange={(next) => onChange(next as V)} className={cx("flex flex-wrap gap-5", className)}>
      {options.map((option) => (
        <label key={option.value} className="flex h-5 cursor-pointer items-center gap-2 text-13 text-ink-2">
          <Radio.Root
            value={option.value}
            className="relative size-4 shrink-0 rounded-full bg-white shadow-[inset_0_0_0_1.5px_#cfcac0] outline-none focus-visible:shadow-focus data-checked:shadow-[inset_0_0_0_1.5px_var(--color-brand)]"
          >
            <Radio.Indicator className="absolute inset-1 rounded-full bg-brand" />
          </Radio.Root>
          {option.label}
        </label>
      ))}
    </BaseRadioGroup>
  );
}

/** An on/off switch for a setting that applies at once, without a save button. */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly label: string;
  readonly disabled?: boolean | undefined;
}) {
  return (
    <BaseSwitch.Root
      checked={checked}
      onCheckedChange={(next) => onChange(next)}
      disabled={disabled}
      aria-label={label}
      className="relative h-5 w-[34px] shrink-0 rounded-full bg-line-4 outline-none transition-colors focus-visible:shadow-focus data-checked:bg-brand data-disabled:opacity-45"
    >
      <BaseSwitch.Thumb className="absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-[0_1px_2px_rgb(28_27_25/0.2)] transition-transform duration-150 data-checked:translate-x-[14px]" />
    </BaseSwitch.Root>
  );
}
