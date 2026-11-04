import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { cx } from "../ui.js";

const CloseMenu = createContext<() => void>(() => undefined);

const ITEMS = '[role^="menuitem"]:not([aria-disabled="true"])';

/** A button that opens a list of choices above or below it; Escape, a choice or a click outside closes it. */
export function Menu({
  label,
  trigger,
  triggerClassName,
  side = "bottom",
  align = "start",
  className,
  children,
}: {
  readonly label: string;
  readonly trigger: ReactNode;
  readonly triggerClassName: string;
  readonly side?: "top" | "bottom";
  readonly align?: "start" | "end";
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const list = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>(`${ITEMS}[aria-checked="true"]`)?.focus() ??
      list.current?.querySelector<HTMLElement>(ITEMS)?.focus();
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...(list.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          ref={list}
          id={id}
          role="menu"
          aria-label={label}
          onKeyDown={move}
          className={cx(
            "absolute z-10 flex max-h-96 flex-col overflow-y-auto rounded-lg border border-zinc-200 bg-white p-1 shadow-lg",
            side === "top" ? "bottom-full mb-1" : "top-full mt-1",
            align === "start" ? "left-0" : "right-0",
            className,
          )}
        >
          <CloseMenu value={close}>{children}</CloseMenu>
        </div>
      ) : null}
    </div>
  );
}

const ITEM =
  "flex w-full min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-zinc-800 outline-none hover:bg-zinc-100 focus-visible:bg-zinc-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-40";

export function MenuItem({
  onSelect,
  disabled = false,
  keepOpen = false,
  children,
}: {
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  readonly keepOpen?: boolean;
  readonly children: ReactNode;
}) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitem"
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        onSelect();
        if (!keepOpen) close();
      }}
      className={ITEM}
    >
      {children}
    </button>
  );
}

export function MenuRadioItem({
  checked,
  onSelect,
  disabled = false,
  children,
}: {
  readonly checked: boolean;
  readonly onSelect: () => void;
  readonly disabled?: boolean;
  readonly children: ReactNode;
}) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (disabled) return;
        onSelect();
        close();
      }}
      className={cx(ITEM, checked && "bg-zinc-50")}
    >
      <span aria-hidden="true" className="mt-1.5 grid w-3 shrink-0 place-items-center">
        {checked ? <span className="size-1.5 rounded-full bg-zinc-900" /> : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">{children}</span>
    </button>
  );
}

export function MenuLabel({ children }: { readonly children: ReactNode }) {
  return <p className="px-2 pt-1.5 pb-1 text-[11px] font-medium text-zinc-500">{children}</p>;
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px shrink-0 bg-zinc-100" />;
}

/** A choice's name, and below it in grey what tells it apart. */
export function ChoiceText({ name, detail }: { readonly name: string; readonly detail?: string | undefined }) {
  return (
    <>
      <span className="truncate leading-5">{name}</span>
      {detail ? <span className="truncate text-[11px] leading-4 text-zinc-500">{detail}</span> : null}
    </>
  );
}
