import { useActionMutation } from "@parlor/client/react";
import { useEffect, useRef, useState } from "react";

import { toast } from "../../components/ui/toast.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage } from "../../lib/format.js";

const m = messages({ "zh-TW": { label: "主題色", custom: "自訂顏色" }, en: { label: "Color", custom: "Custom color" } });

const PRESETS = ["#2F6B55", "#8A5A3B", "#3F6FB5", "#8E4F72", "#1C1B19"] as const;

/** The site's widget color: five presets and a picker, saved at once. Viewers see it, admins change it. */
export function AccentPicker({ siteId, accent, onPreview, canAdmin }: { readonly siteId: string; readonly accent: string; readonly onPreview: (accent: string) => void; readonly canAdmin: boolean }) {
  const save = useActionMutation("setEmbedAccent");
  const [value, setValue] = useState(accent);
  useEffect(() => setValue(accent), [accent]);
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pending.current), []);
  // A picker reports every color it passes while dragged; save the one it stops on.
  const pick = (next: string, delay = 0) => {
    const upper = next.toUpperCase();
    setValue(upper);
    onPreview(upper);
    window.clearTimeout(pending.current);
    pending.current = window.setTimeout(() => save.mutate({ siteId, accent: upper } as never, { onError: (error) => toast({ title: errorMessage(error) }) }), delay);
  };
  const custom = !PRESETS.includes(value as (typeof PRESETS)[number]);
  return (
    <div className="flex items-center gap-2.5 text-12.5 text-mute">
      <span>{m("label")}</span>
      <div className="flex items-center gap-1.5">
        {PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            aria-label={preset}
            aria-pressed={value === preset}
            disabled={!canAdmin}
            onClick={() => pick(preset)}
            style={{ background: preset, boxShadow: value === preset ? `0 0 0 2px #fff, 0 0 0 3.5px ${preset}` : "inset 0 0 0 1px rgb(0 0 0 / 0.08)" }}
            className="size-[18px] rounded-full outline-none focus-visible:shadow-focus disabled:cursor-not-allowed"
          />
        ))}
        <label
          title={m("custom")}
          style={custom ? { background: value, boxShadow: `0 0 0 2px #fff, 0 0 0 3.5px ${value}` } : undefined}
          className={cx("relative size-[18px] overflow-hidden rounded-full", custom ? "" : "bg-[conic-gradient(#e66,#ec6,#6c8,#68e,#c6e,#e66)]", canAdmin ? "cursor-pointer" : "cursor-not-allowed")}
        >
          <input type="color" aria-label={m("custom")} disabled={!canAdmin} value={value.toLowerCase()} onChange={(event) => pick(event.target.value, 500)} className="absolute inset-0 cursor-[inherit] opacity-0" />
        </label>
      </div>
      <span className="w-[62px] font-mono text-11.5 text-ink-2">{value}</span>
    </div>
  );
}
