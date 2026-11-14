/**
 * iOS zooms the page into any field whose text is under 16px when it gets focus, and leaves it
 * zoomed. `maximum-scale=1` stops that; iOS keeps pinch-zoom working regardless, so people can still
 * zoom. Android neither auto-zooms nor ignores the setting (it would lose pinch-zoom), so it is
 * added on iOS and iPadOS alone.
 */
export function preventFocusZoomOnIos(): void {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!ios) return;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta || /maximum-scale/.test(meta.content)) return;
  meta.content = `${meta.content}, maximum-scale=1`;
}
