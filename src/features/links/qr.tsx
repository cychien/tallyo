import { useMemo } from "react";
import { encode } from "uqr";

import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";

const m = messages({ "zh-TW": { qr: "{value} 的 QR code" }, "zh-CN": { qr: "{value} 的 QR code" }, en: { qr: "QR code for {value}" } });

function qrPath(value: string): { readonly size: number; readonly path: string } {
  const qr = encode(value, { border: 1 });
  return { size: qr.size, path: qr.data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join("") };
}

/** A short link's QR code, drawn crisp at any size. */
export function LinkQr({ value, className }: { readonly value: string; readonly className?: string | undefined }) {
  const { size, path } = useMemo(() => qrPath(value), [value]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={m("qr", { value })} shapeRendering="crispEdges" className={cx("bg-white text-ink", className)}>
      <path d={path} fill="currentColor" />
    </svg>
  );
}

/** Saves the QR code of `value` as a 1024 px PNG, big enough to print. */
export async function downloadQr(value: string, filename: string): Promise<void> {
  const { size, path } = qrPath(value);
  const pixels = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = pixels;
  canvas.height = pixels;
  const context = canvas.getContext("2d");
  if (!context) return;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, pixels, pixels);
  context.scale(pixels / size, pixels / size);
  context.fillStyle = "#1C1B19";
  context.fill(new Path2D(path));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
