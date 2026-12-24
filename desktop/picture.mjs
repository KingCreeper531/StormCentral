// @ts-check
/**
 * The window of Broadcast mode's picture: it's what a streaming program
 * captures, so it has the picture's shape, unlike the other pop-outs. Nothing
 * here needs Electron (picture.test.mjs).
 */

/** @typedef {import("./window-state.mjs").Bounds} Bounds */

/** The page asks for a window in the picture's shape (openPicture in src/lib/broadcast/link.ts). @param {string} features */
export function isTall(features) {
  const size = (/** @type {string} */ name) => Number(new RegExp(`(?:^|,)\\s*${name}=(\\d+)`).exec(features)?.[1]);
  return size("height") > size("width");
}

/**
 * Where a new one opens, and how large its page is: the size of the video, or
 * as large as this monitor has room for (as pictureSize in link.ts, which only
 * knows the monitor of the controls).
 * @param {boolean} tall @param {{ x: number, y: number, width: number, height: number }} area
 */
export function newPictureBounds(tall, area) {
  const [w, h] = tall ? [1080, 1920] : [1920, 1080];
  const k = Math.min(1, (area.width * 0.9) / w, (area.height * 0.86) / h);
  const width = Math.round(w * k);
  const height = Math.round(h * k);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

/**
 * Its last place, unless it had the other shape by then: wide or vertical can
 * be switched while it's open.
 * @template {{ bounds: Bounds, maximized: boolean }} T @param {T} saved @param {boolean} tall @returns {T | null}
 */
export function savedPicture(saved, tall) {
  const { x, width, height } = saved.bounds;
  return x !== undefined && height > width === tall ? saved : null;
}
