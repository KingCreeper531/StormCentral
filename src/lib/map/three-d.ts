/** What the 3D button by the zoom buttons does, and when somebody seems to want it. Pure; components/radar/three-d.tsx has the button. */

/** `say`: nothing would stand on the map from here, so it says to zoom in. */
export type AfterTap = "buildings" | "tilt" | "flatten" | "say";

export function afterTap({ on, flat, terrain, near }: { /** 3D buildings or terrain are on. */ on: boolean; flat: boolean; terrain: boolean; /** Close enough to see buildings. */ near: boolean }): AfterTap {
  if (on && !flat) return "flatten";
  if (!near && !terrain) return "say";
  return on ? "tilt" : "buildings";
}

export type Touches = readonly [readonly [x: number, y: number], readonly [x: number, y: number]];
/** Pixels both fingers go up or down before it counts. */
const FAR_ENOUGH = 24;

/** Two fingers went up or down side by side: how a map is tilted. Not a pinch, and not a map that's pushed sideways. */
export function triedToTilt(from: Touches, to: Touches): boolean {
  const [a, b] = [0, 1].map((i) => [to[i]![0] - from[i]![0], to[i]![1] - from[i]![1]] as const) as [readonly [number, number], readonly [number, number]];
  if (Math.min(Math.abs(a[1]), Math.abs(b[1])) < FAR_ENOUGH || Math.sign(a[1]) !== Math.sign(b[1])) return false;
  if (Math.abs(a[0]) + Math.abs(b[0]) > (Math.abs(a[1]) + Math.abs(b[1])) / 2) return false;
  const apart = (t: Touches) => Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]);
  return Math.abs(apart(to) / Math.max(1, apart(from)) - 1) < 0.2;
}
