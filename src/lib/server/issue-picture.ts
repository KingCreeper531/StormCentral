import "server-only";
import { sniffImage } from "./image";
import type { Picture } from "./issues-repo";

/** The website's page sends at most 1600 pixels a side. A small file can hold a picture of billions: such a one isn't opened. */
const MOST_PIXELS = 1600 * 1600 * 1.1;
const LARGEST = 1024 * 1024;
/** Smaller each time until it fits: leaves and gravel take the most room. */
const SIZES = [[1600, 80], [1600, 60], [1200, 60], [800, 50]] as const;

let line: Promise<unknown> = Promise.resolve();

/**
 * A stranger's picture, drawn anew as WebP: only its pixels are kept, so neither place and time nor anything else hidden in the
 * file is. One at a time. Null when it isn't a picture, or can't be drawn: the file as it was sent is never kept.
 */
export function redraw(raw: Uint8Array): Promise<Picture | null> {
  const next = line.then(async () => {
    if (!sniffImage(raw)) return null;
    try {
      const { default: sharp } = await import("sharp");
      for (const [side, quality] of SIZES) {
        const { data, info } = await sharp(raw, { limitInputPixels: MOST_PIXELS, failOn: "error", animated: false })
          .timeout({ seconds: 10 })
          .rotate()
          .resize({ width: side, height: side, fit: "inside", withoutEnlargement: true })
          .webp({ quality })
          .toBuffer({ resolveWithObject: true });
        if (data.byteLength <= LARGEST) return { bytes: new Uint8Array(data), mime: "image/webp", width: info.width, height: info.height } satisfies Picture;
      }
      return null;
    } catch {
      return null;
    }
  });
  line = next.catch(() => {});
  return next;
}
