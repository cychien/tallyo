import { type ReactNode, useState } from "react";

import { CheckIcon, CloseIcon, CopyIcon } from "./icons.js";

/** A card above the conversation for one task at a time: linking, devices, disconnecting. */
export function Panel({
  title,
  onClose,
  children,
}: {
  readonly title: string;
  readonly onClose?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="mx-3 mt-3 flex flex-col gap-2 rounded-xl bg-white p-3.5 text-[13px] leading-relaxed text-zinc-600 shadow-xs ring-1 ring-zinc-900/10"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-zinc-900">{title}</p>
        {onClose ? (
          <button
            type="button"
            aria-label="關閉"
            onClick={onClose}
            className="-mt-0.5 -mr-1 rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <CloseIcon size={14} />
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** A command to run in a terminal, with a button that copies it. */
export function CommandBlock({ command }: { readonly command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard.writeText(command).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="flex w-full items-start gap-1 rounded-lg bg-zinc-100 py-1.5 pr-1.5 pl-3 text-left">
      <code
        data-testid="connect-command"
        className="min-w-0 flex-1 py-1 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap text-zinc-900 select-all"
      >
        {command}
      </code>
      <button
        type="button"
        aria-label={copied ? "已複製" : "複製指令"}
        onClick={copy}
        className="mt-0.5 shrink-0 rounded-md p-1.5 text-zinc-500 hover:bg-white hover:text-zinc-900"
      >
        {copied ? <CheckIcon size={14} strokeWidth={2} /> : <CopyIcon size={14} />}
      </button>
    </div>
  );
}
