/** An outline as our data files hold it, unpacked: the corners' longitudes and latitudes, and the box around them. */
export type Ring = { x: number[]; y: number[]; west: number; east: number; south: number; north: number };

/** Differences of a degree's parts, `per` to a degree, five bits to a character (scripts/make-us-outline.mjs: 1000, make-us-states.mjs: 100). */
export const unpackBy = (per: number) => (s: string): Ring => {
  const at = [0, 0];
  const out: [number[], number[]] = [[], []];
  let k = 0;
  let n = 0;
  let shift = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i) - 63;
    n |= (c & 0x1f) << shift;
    shift += 5;
    if (c >= 0x20) continue;
    at[k]! += n & 1 ? ~(n >> 1) : n >> 1;
    out[k]!.push(at[k]! / per);
    k = 1 - k;
    n = shift = 0;
  }
  const [x, y] = out;
  return { x, y, west: Math.min(...x), east: Math.max(...x), south: Math.min(...y), north: Math.max(...y) };
};
