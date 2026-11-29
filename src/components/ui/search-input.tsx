import { Cancel01Icon, Search01Icon } from "@hugeicons/core-free-icons";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { Icon } from "../icon.js";

const m = messages({ "zh-TW": { clear: "清除搜尋" }, "zh-CN": { clear: "清除搜索" }, en: { clear: "Clear search" } });

/** A toolbar search box (32px, like the toolbar selects) with a clear button once it has text. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder: string;
  readonly label?: string | undefined;
  readonly className?: string | undefined;
}) {
  return (
    <label
      className={cx(
        "flex h-8 min-w-0 items-center gap-[7px] rounded-md bg-white pr-1 pl-2.5 text-13 text-ink shadow-[inset_0_0_0_1px_var(--color-line-3),0_1px_1px_rgb(28_27_25/0.03)] transition-shadow focus-within:shadow-focus",
        className,
      )}
    >
      <Icon icon={Search01Icon} size={15} className="text-mute-2" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-mute-2 [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button type="button" aria-label={m("clear")} onClick={() => onChange("")} className="grid size-6 shrink-0 place-items-center rounded-sm text-faint hover:bg-well hover:text-ink">
          <Icon icon={Cancel01Icon} size={13} />
        </button>
      ) : null}
    </label>
  );
}
