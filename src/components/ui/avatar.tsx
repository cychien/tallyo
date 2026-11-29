import { PlusIcon } from "@hugeicons/core-free-icons";
import { type ChangeEvent, useRef, useState } from "react";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { resizeImage } from "../../lib/image.js";
import { Icon, type IconData } from "../icon.js";
import { Button } from "./button.js";

const m = messages({
  "zh-TW": { unreadable: "無法讀取這張圖片", uploadPhoto: "上傳照片", uploadImage: "上傳圖片", remove: "移除" },
  "zh-CN": { unreadable: "无法读取这张图片", uploadPhoto: "上传照片", uploadImage: "上传图片", remove: "移除" },
  en: { unreadable: "Couldn't read this image", uploadPhoto: "Upload photo", uploadImage: "Upload image", remove: "Remove" },
});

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

export type AvatarKind = "site" | "org" | "person" | "visitor";

/**
 * A site, organization or person: the uploaded image, else (also when it cannot load) the first
 * character on a tone. Organizations are ink squares, people are circles, sites are tinted squares,
 * and a site's visitors are circles tinted by their id, so one visitor keeps a color down a list.
 * `icon` stands in for the initial, as for an anonymous visitor who has no name.
 */
export function Avatar({
  kind,
  name,
  seed,
  image,
  size = 22,
  icon,
  className,
}: {
  readonly kind: AvatarKind;
  readonly name: string;
  readonly seed?: string | undefined;
  readonly image?: string | null | undefined;
  readonly size?: number;
  readonly icon?: IconData | undefined;
  readonly className?: string | undefined;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const radius = kind === "person" || kind === "visitor" ? "9999px" : `${Math.round(size * 0.28)}px`;
  const style = { width: size, height: size, borderRadius: radius, fontSize: Math.max(10, Math.round(size * 0.45)) };
  if (image && image !== broken) {
    return (
      <img
        src={image}
        alt=""
        width={size}
        height={size}
        style={style}
        onError={() => setBroken(image)}
        className={cx("shrink-0 object-cover shadow-[inset_0_0_0_1px_rgb(28_27_25/0.06)]", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      style={style}
      className={cx(
        "grid shrink-0 place-items-center font-medium select-none",
        kind === "org"
          ? "bg-ink text-[#f7f4ee]"
          : kind === "person"
            ? "bg-tone-sand-bg text-tone-sand-fg"
            : kind === "visitor"
              ? cx(toneOf(seed ?? name), "outline-1 -outline-offset-1 outline-ink/10")
              : cx(toneOf(seed ?? name), "shadow-[inset_0_0_0_1px_rgb(28_27_25/0.06)]"),
        className,
      )}
    >
      {icon ? <Icon icon={icon} size={Math.round(size * 0.6)} /> : initialOf(name)}
    </span>
  );
}

/**
 * Pick, resize to a 256px WebP, and hand back a data URL; `null` removes the image. The choice
 * shows at once and stays until `image` is the saved one, whose URL the browser loads only then.
 */
export function AvatarUploader({
  kind,
  name,
  seed,
  image,
  hint,
  onChange,
  disabled,
}: {
  readonly kind: AvatarKind;
  readonly name: string;
  readonly seed?: string | undefined;
  readonly image: string | null | undefined;
  readonly hint: string;
  /** Saves the choice; rejects when it could not, and the saved image shows again. */
  readonly onChange: (image: string | null) => Promise<unknown>;
  readonly disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const saved = image ?? null;
  const [choice, setChoice] = useState<{ readonly image: string | null; readonly over: string | null; readonly saving: boolean } | null>(null);
  if (choice && choice.over !== saved) setChoice(null);
  const saving = choice?.saving ?? false;
  const save = (next: string | null) => {
    setChoice({ image: next, over: saved, saving: true });
    void onChange(next).then(
      () => setChoice((current) => current && { ...current, saving: false }),
      () => setChoice(null),
    );
  };
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    try {
      save(await resizeImage(file, 256));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : m("unreadable"));
    }
  };
  return (
    <div className="flex items-center gap-4">
      <Avatar kind={kind} name={name} seed={seed} image={choice ? choice.image : saved} size={64} className={kind === "person" ? "" : "!rounded-[16px] text-26"} />
      <div className="grid gap-2">
        <div className="flex flex-wrap gap-0.5">
          <Button icon={PlusIcon} onClick={() => input.current?.click()} disabled={disabled || saving} loading={saving && choice?.image !== null}>
            {kind === "person" ? m("uploadPhoto") : m("uploadImage")}
          </Button>
          {saved || choice?.image ? (
            <Button variant="ghost" onClick={() => save(null)} disabled={disabled || saving} loading={saving && choice?.image === null}>
              {m("remove")}
            </Button>
          ) : null}
        </div>
        <p className={cx("text-12 leading-[18px]", error ? "text-danger" : "text-mute-2")}>{error ?? hint}</p>
      </div>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(event) => void pick(event)} />
    </div>
  );
}
