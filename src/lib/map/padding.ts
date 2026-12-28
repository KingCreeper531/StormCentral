/** What covers a map's edges, px. */
export type Padding = { top: number; right: number; bottom: number; left: number };

/** Smaller than this a map is a phone's under a warning, or held sideways: what covers it is most of it. */
const LOW = 400;

/**
 * Shrink padding pairs that would leave less than ~35% of the map (min 160 px) to frame things in. A low map keeps its
 * padding down to 48 px: with less of it the place would lie under the very warning it is in.
 */
export function clampPadding(p: Padding, w: number, h: number): Padding {
  const fit = (a: number, b: number, size: number): [number, number] => {
    const max = size - Math.min(size, size < LOW ? 48 : Math.max(160, size * 0.35));
    if (a + b <= max) return [a, b];
    const k = Math.max(0, max / (a + b));
    return [Math.round(a * k), Math.round(b * k)];
  };
  const [left, right] = fit(p.left, p.right, w);
  const [top, bottom] = fit(p.top, p.bottom, h);
  return { top, right, bottom, left };
}
