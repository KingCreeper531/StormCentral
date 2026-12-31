import "server-only";
import { sniffImage } from "./image";
import type { Picture } from "./issues-repo";

/** The website's page sends at most 1600 pixels a side. A small file can hold a picture of billions: such a one isn't opened. */
const MOST_PIXELS = 1600 * 1600 * 1.1;
const LARGEST = 1024 * 1024;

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
      const { data, info } = await sharp(raw, { limitInputPixels: MOST_PIXELS, failOn: "error", animated: false })
        .timeout({ seconds: 10 })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      return data.byteLength <= LARGEST ? ({ bytes: new Uint8Array(data), mime: "image/webp", width: info.width, height: info.height } satisfies Picture) : null;
    } catch {
      return null;
    }
  });
  line = next.catch(() => {});
  return next;
}
