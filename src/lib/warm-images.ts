/**
 * Starts downloading images before anything shows them, so they are cached when they do: art of a
 * page from its route's loader, in parallel with the page's code; art of dialogs and panels once the
 * app is idle. Images stay hashed files, cached across deploys, never inlined into JavaScript.
 */
const warmed = new Map<string, HTMLImageElement>();

export function warmImages(urls: readonly string[]): void {
  for (const url of urls) {
    if (warmed.has(url)) continue;
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    warmed.set(url, image);
  }
}

export function warmImagesWhenIdle(urls: readonly string[]): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(() => warmImages(urls), { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(() => warmImages(urls), 1500);
  return () => window.clearTimeout(id);
}
