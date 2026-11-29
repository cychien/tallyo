import { Combobox } from "@base-ui/react/combobox";
import { Cancel01Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

const m = messages({
  "zh-TW": { create: "新增「{tag}」", remove: "移除標籤 {tag}", removeHint: "按 Backspace 移除" },
  "zh-CN": { create: "添加“{tag}”", remove: "移除标签 {tag}", removeHint: "按 Backspace 移除" },
  en: { create: "Add “{tag}”", remove: "Remove tag {tag}", removeHint: "Press Backspace to remove" },
});

interface TagItem {
  readonly value: string;
  /** The typed text, offered as a new tag because no existing one matches it. */
  readonly create?: true;
}

const MAX_TAGS = 20;

function clean(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/**
 * Tags as chips with the site's other tags to pick from (a picked one leaves the list): typing
 * filters them, and a tag that does not exist yet is offered to add. Enter or a comma adds what is typed; Backspace on an empty
 * field removes the last chip. Tags compare ignoring case, the first spelling kept.
 */
export function TagsInput({
  value,
  onChange,
  options,
  id,
  label,
  placeholder,
  className,
}: {
  readonly value: readonly string[];
  readonly onChange: (tags: readonly string[]) => void;
  /** The site's tags, most used first. */
  readonly options: readonly string[];
  readonly id?: string | undefined;
  readonly label: string;
  readonly placeholder?: string | undefined;
  readonly className?: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const typed = clean(query);
  const has = (tags: readonly string[], tag: string) => tags.some((existing) => existing.toLowerCase() === tag.toLowerCase());
  const unpicked = options.filter((tag) => !has(value, tag));
  const items: TagItem[] = [...unpicked.map((tag) => ({ value: tag })), ...(typed && !has([...value, ...unpicked], typed) ? [{ value: typed, create: true as const }] : [])];
  const selected = value.map((tag) => ({ value: tag }));

  const add = (tag: string) => {
    const next = clean(tag);
    if (next && !has(value, next)) onChange([...value, next].slice(0, MAX_TAGS));
    setQuery("");
  };

  return (
    <Combobox.Root
      items={items}
      multiple
      value={selected}
      // Base UI clears the chips on Escape once the list is closed; Escape should only close the list.
      onValueChange={(next: TagItem[], details) => {
        if (details.reason === "escape-key") return;
        onChange(next.map((item) => item.value).slice(0, MAX_TAGS));
        setQuery("");
      }}
      inputValue={query}
      onInputValueChange={setQuery}
      itemToStringLabel={(item: TagItem) => item.value}
      isItemEqualToValue={(item: TagItem, other: TagItem) => item.value.toLowerCase() === other.value.toLowerCase()}
      autoHighlight
    >
      <Combobox.InputGroup
        className={cx("flex min-h-9 min-w-0 cursor-text flex-wrap items-center gap-1.5 rounded-field bg-white px-2 py-1 shadow-field transition-shadow focus-within:shadow-focus", className)}
      >
        <Combobox.Chips aria-label={value.length > 0 ? label : undefined} className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {value.map((tag) => (
            <Combobox.Chip
              key={tag}
              aria-label={tag}
              aria-description={m("removeHint")}
              className="flex h-6 items-center gap-1 rounded-md bg-well pr-1 pl-2 text-12.5 text-ink-2 outline-none focus-within:shadow-focus data-highlighted:shadow-focus"
            >
              {tag}
              <Combobox.ChipRemove aria-label={m("remove", { tag })} className="grid size-4 place-items-center rounded-sm text-faint hover:text-ink">
                <Icon icon={Cancel01Icon} size={11} />
              </Combobox.ChipRemove>
            </Combobox.Chip>
          ))}
          <Combobox.Input
            id={id}
            aria-label={label}
            placeholder={value.length === 0 ? placeholder : undefined}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(event) => {
              if ((event.key === "," || event.key === "，") && typed) {
                event.preventDefault();
                add(typed);
              }
            }}
            onBlur={() => add(query)}
            className="h-7 min-w-16 flex-1 bg-transparent px-1 text-13.5 text-ink outline-none placeholder:text-faint"
          />
        </Combobox.Chips>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={6} align="start" className="z-50 outline-none">
          <Combobox.Popup className="max-h-[min(18rem,var(--available-height))] w-[var(--anchor-width)] max-w-[var(--available-width)] overflow-y-auto overscroll-contain rounded-xl bg-white p-1.5 shadow-pop outline-none transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0 data-empty:hidden">
            <Combobox.List>
              {(item: TagItem) => (
                <Combobox.Item
                  key={item.create ? `create:${item.value}` : item.value}
                  value={item}
                  className="flex min-h-[30px] items-center gap-2 rounded-[7px] px-2 text-13 text-ink-2 outline-none select-none data-highlighted:bg-well"
                >
                  {item.create ? (
                    <>
                      <Icon icon={PlusSignIcon} size={13} className="text-mute-2" />
                      <span className="min-w-0 flex-1 truncate">{m("create", { tag: item.value })}</span>
                    </>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">{item.value}</span>
                  )}
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
