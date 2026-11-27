import { SHARE_SIZE } from "../../../embeds/share-card.js";

/** The Tallyo mark as a data URL, for the share card: a canvas taints itself on another origin's image. */
let markLoading: Promise<string | undefined> | undefined;
export function markDataUrl(): Promise<string | undefined> {
  markLoading ??= fetch("/brand/mark-192.png")
    .then((response) => (response.ok ? response.blob() : Promise.reject(new Error("mark"))))
    .then((blob) => new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }))
    .catch(() => undefined);
  return markLoading;
}

/** Draws the card's SVG into a 1080x1080 PNG, as a data URL. */
export async function svgToPng(svg: string): Promise<string> {
  // A data URL, not a blob: the app's CSP allows data: images only.
  const image = new Image();
  image.decoding = "async";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = SHARE_SIZE;
  canvas.height = SHARE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.drawImage(image, 0, 0, SHARE_SIZE, SHARE_SIZE);
  return canvas.toDataURL("image/png");
}

export function dataUrlToFile(dataUrl: string, name: string): File {
  const [head, body] = dataUrl.split(",");
  const type = /data:([^;]+)/.exec(head ?? "")?.[1] ?? "image/png";
  const bytes = Uint8Array.from(atob(body ?? ""), (char) => char.charCodeAt(0));
  return new File([bytes], name, { type });
}

export function download(dataUrl: string, name: string): void {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = name;
  link.click();
}
