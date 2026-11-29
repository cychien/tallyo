import { useEffect, useState } from "react";

import { Tooltip } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";

const m = messages({
  "zh-TW": { copied: "已複製", copyFailed: "無法複製", copy: "複製 {url}" },
  "zh-CN": { copied: "已复制", copyFailed: "无法复制", copy: "复制 {url}" },
  en: { copied: "Copied", copyFailed: "Couldn't copy", copy: "Copy {url}" },
});

/** A URL as a badge on one line, cut short when it does not fit; a click copies it whole and a tooltip says so. */
export function CopyBadge({ url, shown, className }: { readonly url: string; readonly shown: string; readonly className?: string | undefined }) {
  const [result, setResult] = useState<"copied" | "copyFailed" | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), 1600);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <Tooltip content={result ? m(result) : null} open={result !== null}>
      <button
        type="button"
        aria-label={m("copy", { url })}
        title={url}
        onClick={() =>
          void navigator.clipboard.writeText(url).then(
            () => setResult("copied"),
            () => setResult("copyFailed"),
          )
        }
        className={cx(
          "flex h-[22px] max-w-full min-w-0 items-center rounded-md bg-well px-1.5 text-12.5 text-ink-2 outline-none hover:bg-well-2 hover:text-ink focus-visible:shadow-focus",
          className,
        )}
      >
        <span className="truncate">{shown}</span>
      </button>
    </Tooltip>
  );
}

/** A URL as people read it: no scheme, its path and query decoded. */
export function readableUrl(url: string): string {
  const parsed = new URL(url);
  return `${parsed.host}${decoded(parsed.pathname)}${decoded(parsed.search)}`;
}

/** `text` with its %-escapes decoded, or as it is when they are malformed. */
export function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
