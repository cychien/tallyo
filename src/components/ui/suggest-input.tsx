import { Autocomplete } from "@base-ui/react/autocomplete";
import type { ReactNode } from "react";

import { cx } from "../../lib/cx.js";

export interface Suggestion {
  readonly value: string;
  /** Shown muted on the right, e.g. how often the value was seen. */
  readonly hint?: ReactNode;
}

/**
 * A text input that offers values as you type, like the kit's `Input`. Typing anything else is
 * fine: suggestions only help. `filter={false}` when the caller already narrowed them (server-side).
 */
export function SuggestInput({
  value,
  onChange,
  suggestions,
  filter = true,
  placeholder,
  label,
  invalid = false,
  disabled = false,
  className,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly suggestions: readonly Suggestion[];
  readonly filter?: boolean;
  readonly placeholder?: string | undefined;
  readonly label: string;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly className?: string | undefined;
}) {
  const { contains } = Autocomplete.useFilter();
  return (
    <Autocomplete.Root
      items={suggestions as Suggestion[]}
      value={value}
      onValueChange={(next) => onChange(next)}
      itemToStringValue={(item: Suggestion) => item.value}
      filter={filter ? (item: Suggestion, query: string) => contains(item.value, query) : null}
      openOnInputClick
      disabled={disabled}
    >
      <Autocomplete.Input
        aria-label={label}
        aria-invalid={invalid || undefined}
        placeholder={placeholder}
        className={cx(
          "h-9 min-w-0 rounded-field bg-white px-3 text-13.5 text-ink shadow-field outline-none transition-shadow placeholder:text-faint focus:shadow-focus disabled:bg-sunk disabled:text-mute aria-invalid:shadow-[inset_0_0_0_1px_var(--color-danger)]",
          className,
        )}
      />
      <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={6} align="start" className="z-50 outline-none">
          <Autocomplete.Popup className="max-h-[min(var(--available-height),280px)] w-[max(var(--anchor-width),220px)] max-w-[var(--available-width)] origin-[var(--transform-origin)] overflow-y-auto rounded-xl bg-white p-1.5 shadow-pop outline-none transition-[opacity,scale] duration-100 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 data-empty:hidden">
            <Autocomplete.List>
              {(item: Suggestion) => (
                <Autocomplete.Item
                  key={item.value}
                  value={item}
                  className="flex h-[30px] items-center gap-2 rounded-[7px] px-2 text-13 text-ink-2 outline-none select-none data-highlighted:bg-well"
                >
                  <span className="min-w-0 flex-1 truncate">{item.value}</span>
                  {item.hint !== undefined ? <span className="shrink-0 text-11.5 text-faint">{item.hint}</span> : null}
                </Autocomplete.Item>
              )}
            </Autocomplete.List>
          </Autocomplete.Popup>
        </Autocomplete.Positioner>
      </Autocomplete.Portal>
    </Autocomplete.Root>
  );
}
