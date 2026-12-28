/**
 * What each pixel of one of SMN's radar pictures says. Their pictures show echoes in colors on two that stand for
 * "nothing": one inside the radar's circle, one in the corners outside it. We know no table that gives the colors'
 * values, so they stay SMN's own.
 */
import type { Pixels } from "../png";

/** The radar doesn't look there; it looked and saw nothing; an echo; what we took out: it isn't known what is there. */
export const OUTSIDE = 0;
export const CLEAR = 1;
export const ECHO = 2;
export const UNKNOWN = 3;

const AROUND = 720; // half degrees
/** Nearer than this everything is thin, and the ground shows. */
const FROM = 60;
/** Fewer pixels than this in one piece: about 8 km² in the widest pictures, which are 900 km across. */
const SPECK = 10;

/**
 * Other people's transmitters show as lines from the radar outwards. A direction is one when, seen from the radar, most
 * of its echoes further out have nothing to either side, along a good part of the way. Specks of a few pixels are
 * mostly noise. Neither is painted as rain, nor told as dry.
 */
export function look({ width: w, height: h, rgba }: Pixels): Uint8Array {
  if (w !== h) throw new Error("Not a picture we can read: not square");
  // The two empty colors are see-through, but still written in the file.
  const color = (i: number) => (rgba[4 * i + 3] ? -1 : (rgba[4 * i]! << 16) | (rgba[4 * i + 1]! << 8) | rgba[4 * i + 2]!);
  const outside = color(0);
  const half = w / 2;
  const empty = new Map<number, number>();
  const out = new Uint8Array(w * h);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      const c = color(i);
      const far = Math.hypot(x + 0.5 - half, y + 0.5 - half) > half;
      out[i] = far || c === outside ? OUTSIDE : c < 0 ? ECHO : CLEAR;
      if (out[i] === CLEAR) empty.set(c, (empty.get(c) ?? 0) + 1);
    }
  // Without the circle an empty corner and an empty sky would look alike.
  if (outside < 0 || [w - 1, w * (h - 1), w * h - 1].some((i) => color(i) !== outside) || Math.max(0, ...empty.values()) < 0.1 * w * h) throw new Error("Not a picture we can read: no circle");
  specks(out, w, h);
  lines(out, w, half);
  return out;
}

function specks(out: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== ECHO || seen[i]) continue;
    const all = [i];
    seen[i] = 1;
    for (let k = 0; k < all.length; k++) {
      const at = all[k]!;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = (at % w) + dx;
          const j = at + dy * w + dx;
          if (x < 0 || x >= w || j < 0 || j >= w * h || seen[j] || out[j] !== ECHO) continue;
          seen[j] = 1;
          all.push(j);
        }
    }
    if (all.length < SPECK) for (const at of all) out[at] = UNKNOWN;
  }
}

function lines(out: Uint8Array, w: number, half: number) {
  const far = Math.floor(half) - 3;
  // The picture as the radar turned: a row per half degree, specks counted, as lines are often made of them.
  const turned = new Uint8Array(AROUND * far);
  for (let a = 0; a < AROUND; a++) {
    const [dx, dy] = [Math.sin((a * Math.PI) / 360), -Math.cos((a * Math.PI) / 360)];
    for (let r = FROM; r < far; r++) if (out[Math.floor(half + dy * r) * w + Math.floor(half + dx * r)]! >= ECHO) turned[a * far + r] = 1;
  }
  const any = (a: number, r: number, from: number, to: number) => {
    for (let k = from; k <= to; k++) if (turned[((a + k + AROUND) % AROUND) * far + r]) return true;
    return false;
  };
  const bad = new Uint8Array(AROUND);
  for (let a = 0; a < AROUND; a++) {
    let alone = 0;
    let all = 0;
    const parts = new Set<number>();
    for (let r = FROM; r < far; r++) {
      if (!any(a, r, -1, 1)) continue;
      all++;
      if (any(a, r, -8, -4) || any(a, r, 4, 8)) continue;
      alone++;
      parts.add(Math.floor((r - FROM) / 40));
    }
    // A strong line, or a faint one of dots that goes on nearly all the way.
    if ((alone >= 40 && parts.size >= 4 && alone >= 0.6 * all) || (alone >= 15 && parts.size >= 6 && alone >= 0.8 * all)) bad[a] = 1;
  }
  for (let y = 0, i = 0; y < w; y++)
    for (let x = 0; x < w; x++, i++) {
      if (out[i] === OUTSIDE) continue;
      const [dx, dy] = [x + 0.5 - half, y + 0.5 - half];
      if (Math.hypot(dx, dy) < FROM) continue;
      const a = Math.round((Math.atan2(dx, -dy) * 360) / Math.PI + AROUND) % AROUND;
      if (bad[a] || bad[(a + 1) % AROUND] || bad[(a + AROUND - 1) % AROUND]) out[i] = UNKNOWN;
    }
}
