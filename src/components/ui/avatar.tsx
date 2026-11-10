import { PlusIcon } from "@hugeicons/core-free-icons";
import { type ChangeEvent, useRef, useState } from "react";

import { cx } from "../../lib/cx.js";
import { resizeImage } from "../../lib/image.js";
import { Button } from "./button.js";

const TONES = [
  "bg-tone-green-bg text-tone-green-fg",
  "bg-tone-orange-bg text-tone-orange-fg",
  "bg-tone-slate-bg text-tone-slate-fg",
  "bg-tone-plum-bg text-tone-plum-fg",
  "bg-tone-clay-bg text-tone-clay-fg",
] as const;

/** A stable tone per id, so a site or person keeps its color everywhere. */
function toneOf(seed: string): string {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return TONES[Math.abs(hash) % TONES.length]!;
}

export function initialOf(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  const first = Array.from(trimmed)[0]!;
  return /[a-z]/i.test(first) ? first.toUpperCase() : first;
}

export type AvatarKind = "site" | "org" | "person";

/**
 * A site, organization or person: the uploaded image, else the first character on a tone.
 * Organizations are ink squares, people are circles, sites are tinted squares.
 */
export function Avatar({
  kind,
  name,
  seed,
  image,
  size = 22,
  className,
}: {
  readonly kind: AvatarKind;
  readonly name: string;
  readonly seed?: string | undefined;
  readonly image?: string | null | undefined;
  readonly size?: number;
  readonly className?: string | undefined;
}) {
  const radius = kind === "person" ? "9999px" : `${Math.round(size * 0.28)}px`;
  const style = { width: size, height: size, borderRadius: radius, fontSize: Math.max(10, Math.round(size * 0.45)) };
  if (image) return <img src={image} alt="" style={style} className={cx("shrink-0 object-cover shadow-[inset_0_0_0_1px_rgb(28_27_25/0.06)]", className)} />;
  return (
    <span
      aria-hidden
      style={style}
      className={cx(
        "grid shrink-0 place-items-center font-medium select-none",
        kind === "org" ? "bg-ink text-[#f7f4ee]" : kind === "person" ? "bg-tone-sand-bg text-tone-sand-fg" : cx(toneOf(seed ?? name), "shadow-[inset_0_0_0_1px_rgb(28_27_25/0.06)]"),
        className,
      )}
    >
      {initialOf(name)}
    </span>
  );
}

/** Pick, resize to a 256px WebP, and hand back a data URL; `null` removes the image. */
export function AvatarUploader({
  kind,
  name,
  seed,
  image,
  hint,
  onChange,
  disabled,
  busy,
}: {
  readonly kind: AvatarKind;
  readonly name: string;
  readonly seed?: string | undefined;
  readonly image: string | null | undefined;
  readonly hint: string;
  readonly onChange: (image: string | null) => void;
  readonly disabled?: boolean;
  readonly busy?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastChange, setLastChange] = useState<"upload" | "remove">("upload");
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    try {
      const resized = await resizeImage(file, 256);
      setLastChange("upload");
      onChange(resized);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "無法讀取這張圖片");
    }
  };
  return (
    <div className="flex items-center gap-4">
      <Avatar kind={kind} name={name} seed={seed} image={image} size={64} className={kind === "person" ? "" : "!rounded-[16px] text-26"} />
      <div className="grid gap-2">
        <div className="flex flex-wrap gap-2">
          <Button icon={PlusIcon} onClick={() => input.current?.click()} disabled={disabled || busy} loading={busy && lastChange === "upload"}>
            {kind === "person" ? "上傳照片" : "上傳圖片"}
          </Button>
          {image ? (
            <Button
              variant="ghost"
              onClick={() => {
                setLastChange("remove");
                onChange(null);
              }}
              disabled={disabled || busy}
              loading={busy && lastChange === "remove"}
            >
              移除
            </Button>
          ) : null}
        </div>
        <p className={cx("text-11.5 leading-[18px]", error ? "text-danger" : "text-mute-2")}>{error ?? hint}</p>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(event) => void pick(event)} />
    </div>
  );
}
