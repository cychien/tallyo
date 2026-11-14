import { getImage } from "astro:assets";
import type { ImageMetadata } from "astro";

/**
 * A raster illustration at the CSS width it is shown at, with 1x, 2x and 3x candidates: each screen
 * downloads only the density it can show, so phones and retina displays stay sharp and 1x screens light.
 */
export async function art(src: ImageMetadata, cssWidth: number): Promise<{ readonly src: string; readonly srcset: string }> {
  const image = await getImage({ src, width: cssWidth, densities: [1, 2, 3], format: "webp", quality: 90 });
  return { src: image.src, srcset: image.srcSet.attribute };
}
