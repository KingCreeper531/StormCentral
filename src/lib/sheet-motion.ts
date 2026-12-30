/**
 * How the phone's sheet moves (ui/sheet): it follows the finger, and glides to where it rests. Two rules of its own in
 * place of the animation library, which was 39 KB of Radar's start for them; the same numbers, so it feels the same
 * (sheet-motion.test.ts compares them).
 */

/** Stiff and just beyond critical damping: there quickly, and never past its place. Mass 1. */
const STIFFNESS = 420;
const DAMPING = 42;
const DECAY = DAMPING / 2;
const ROOT = Math.sqrt(DECAY * DECAY - STIFFNESS);

export interface Glide {
  to: number;
  /** Where it is `t` seconds after it began, how fast (px a second), and whether it's there. */
  at: (t: number) => { y: number; speed: number; done: boolean };
}

/** From a place, at a speed (px a second), to another. */
export function glide(from: number, to: number, speed: number): Glide {
  const way = to - from;
  const p = (DECAY * way - speed) / ROOT;
  const [slow, fast] = [(way + p) / 2, (way - p) / 2];
  // The last little bit nobody sees; for a short way it's smaller.
  const [still, near] = Math.abs(way) < 5 ? [0.01, 0.005] : [2, 0.5];
  return {
    to,
    at: (t) => {
      const [a, b] = [slow * Math.exp((ROOT - DECAY) * t), fast * Math.exp(-(DECAY + ROOT) * t)];
      const v = (DECAY - ROOT) * a + (DECAY + ROOT) * b;
      const done = Math.abs(v) <= still && Math.abs(a + b) <= near;
      return { y: done ? to : to - a - b, speed: done ? 0 : v, done };
    },
  };
}

/** Past its two ends the sheet gives a twentieth of the way. */
export const held = (y: number, end: number) => (y < 0 ? y * 0.05 : y > end ? end + (y - end) * 0.05 : y);

/**
 * Which of `rests` the sheet goes to when it's let go at `y`; the first is closed, at the bottom, and `now` the one it
 * was taken from. The nearest, by where each is seen: none higher than `edge`, the foot of a warning's bar. Two that are
 * seen at one place: the one it was in, else the open one that is nearer without the bar.
 */
export function restAt(y: number, rests: readonly number[], edge: number, now: number): number {
  // Seen at one place, the lesser part decides.
  const far = (i: number) => Math.abs(Math.max(rests[i]!, edge) - y) * 1e4 + (i === now && y >= edge ? 0 : i ? 1 + Math.abs(rests[i]! - y) : 9e3);
  return y < rests[0]! ? rests.reduce((best, _, i) => (far(i) < far(best) ? i : best), 0) : 0;
}

/** A pull this short, px, goes back: with very large letters two rests can be 24 px apart. */
export const SHORT_PX = 24;
/** The finger has to go this far before the sheet comes along: less is a tap. */
export const DRAG_PX = 3;
/** The speed when it lets go counts over the last bit of its way, ms. */
const SPEED_MS = 100;
/** A flick takes at least this long, ms. */
const LEAST_MS = 40;

export interface Trace {
  x: number;
  y: number;
  /** ms */
  at: number;
}

/** How fast the finger went at the end, px a second downwards. `trace`: where it was in each frame, where it was put down first. `lifted`: when it let go, ms. */
export function fingerSpeed(trace: readonly Trace[], lifted: number): number {
  const last = trace.at(-1)!;
  // One that has stopped before it lets go leaves the sheet where it is.
  if (trace.length < 2 || lifted - last.at > SPEED_MS) return 0;
  let from = trace.findLast((p) => last.at - p.at > SPEED_MS) ?? trace[0]!;
  let least = 0;
  // It rested where it was put down: that isn't part of how it went. What's left may be a few pixels in one moment.
  if (from === trace[0] && trace.length > 2 && last.at - from.at > 2 * SPEED_MS) [from, least] = [trace[1]!, LEAST_MS];
  return last.at > from.at ? ((last.y - from.y) / Math.max(least, last.at - from.at)) * 1000 : 0;
}
