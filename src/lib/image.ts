import { messages } from "../i18n/index.js";

const m = messages({
  "zh-TW": { notImage: "請選擇圖片檔", tooLarge: "圖片太大，請選 10 MB 以內的檔案。", unsupported: "這個瀏覽器無法處理圖片" },
  "zh-CN": { notImage: "请选择图片文件", tooLarge: "图片太大，请选择 10 MB 以内的文件。", unsupported: "这个浏览器无法处理图片" },
  en: { notImage: "Choose an image file", tooLarge: "The image is too large. Choose a file under 10 MB.", unsupported: "This browser can't process images" },
});

/**
 * An image file as a square WebP data URL of `size` px, cropped from the center. Avatars are
 * stored inline (no blob storage), so they are made small here before they leave the browser.
 */
export async function resizeImage(file: File, size: number): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(m("notImage"));
  if (file.size > 10 * 1024 * 1024) throw new Error(m("tooLarge"));
  const bitmap = await loadBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(m("unsupported"));
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  return canvas.toDataURL("image/webp", 0.86);
}

async function loadBitmap(file: File): Promise<CanvasImageSource & { readonly width: number; readonly height: number }> {
  if (file.type !== "image/svg+xml" && "createImageBitmap" in window) return createImageBitmap(file);
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
