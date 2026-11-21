import { Autocomplete as BaseAutocomplete } from "@base-ui/react/autocomplete";
import type { ReactNode } from "react";

import { cx } from "../../lib/cx.js";

export interface AutocompleteItem {
  readonly value: string;
  /** Right-aligned and muted in the list: a count, a type. */
  readonly hint?: ReactNode;
}

/**
 * A free-text input with suggestions under it, styled like `Input`. The typed text is the value;
 * picking a suggestion fills it in. `suffix` sits inside the field on the right (近 30 天 9,812 次).
 */
export function Autocomplete({
  value,
  onChange,
  items,
  id,
  name,
  placeholder,
  suffix,
  autoFocus,
  required,
  invalid,
  limit = 8,
  label,
  className,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly items: readonly AutocompleteItem[];
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly placeholder?: string | undefined;
  readonly suffix?: ReactNode;
  readonly autoFocus?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly limit?: number | undefined;
  readonly label?: string | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <BaseAutocomplete.Root
      items={items as AutocompleteItem[]}
      value={value}
      // Base UI clears the text on Escape once the list is closed; here the text is the value, so Escape only closes the list.
      onValueChange={(next, details) => {
        if (details.reason !== "escape-key") onChange(next);
      }}
      itemToStringValue={(item: AutocompleteItem) => item.value}
      openOnInputClick
      limit={limit}
    >
      <BaseAutocomplete.InputGroup
        className={cx(
          "flex h-9 min-w-0 items-center gap-2 rounded-field bg-white px-3 text-13.5 text-ink shadow-field transition-shadow focus-within:shadow-focus has-[[aria-invalid=true]]:shadow-[inset_0_0_0_1px_var(--color-danger)]",
          className,
        )}
      >
        <BaseAutocomplete.Input
          id={id}
          name={name}
          placeholder={placeholder}
          autoFocus={autoFocus}
          required={required}
          aria-label={label}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
        />
        {suffix ? <span className="shrink-0 text-12 whitespace-nowrap text-faint">{suffix}</span> : null}
      </BaseAutocomplete.InputGroup>
      <BaseAutocomplete.Portal>
        <BaseAutocomplete.Positioner sideOffset={6} align="start" className="z-50 outline-none">
          <BaseAutocomplete.Popup className="w-[var(--anchor-width)] max-w-[var(--available-width)] rounded-xl bg-white p-1.5 shadow-pop outline-none transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0 data-empty:hidden">
            <BaseAutocomplete.List className="max-h-[min(18rem,var(--available-height))] overflow-y-auto overscroll-contain outline-none">
              {(item: AutocompleteItem) => (
                <BaseAutocomplete.Item
                  key={item.value}
                  value={item}
                  className="flex min-h-[30px] items-center gap-2 rounded-[7px] px-2 text-13 text-ink-2 outline-none select-none data-highlighted:bg-well"
                >
                  <span className="min-w-0 flex-1 truncate">{item.value}</span>
                  {item.hint !== undefined ? <span className="shrink-0 text-12 text-faint">{item.hint}</span> : null}
                </BaseAutocomplete.Item>
              )}
            </BaseAutocomplete.List>
          </BaseAutocomplete.Popup>
        </BaseAutocomplete.Positioner>
      </BaseAutocomplete.Portal>
    </BaseAutocomplete.Root>
  );
}
