import { type ReactNode, useState } from "react";

import { messages } from "../i18n/index.js";
import { CheckIcon, CloseIcon, CopyIcon } from "./icons.js";

const m = messages({ "zh-TW": { close: "關閉", copied: "已複製", copy: "複製指令" }, "zh-CN": { close: "关闭", copied: "已复制", copy: "复制命令" }, en: { close: "Close", copied: "Copied", copy: "Copy command" } });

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
      className="relative z-2 mx-3 mt-3 flex flex-col gap-2 rounded-xl bg-white p-3.5 text-13 leading-relaxed text-mute shadow-xs ring-1 ring-ink/10"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-12.5 font-medium text-ink">{title}</p>
        {onClose ? (
          <button
            type="button"
            aria-label={m("close")}
            onClick={onClose}
            className="-mt-0.5 -mr-1 rounded-md p-1 text-faint hover:bg-well hover:text-ink"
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
    <div className="flex w-full items-start gap-1 rounded-lg bg-well py-1.5 pr-1.5 pl-3 text-left">
      <code
        data-testid="connect-command"
        className="min-w-0 flex-1 py-1 font-mono text-12 leading-relaxed break-words whitespace-pre-wrap text-ink select-all"
      >
        {command}
      </code>
      <button
        type="button"
        aria-label={copied ? m("copied") : m("copy")}
        onClick={copy}
        className="mt-0.5 shrink-0 rounded-md p-1.5 text-mute-2 hover:bg-white hover:text-ink"
      >
        {copied ? <CheckIcon size={14} strokeWidth={2.4} /> : <CopyIcon size={14} />}
      </button>
    </div>
  );
}
