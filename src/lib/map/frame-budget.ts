/**
 * One budget of drawing time for everything on a map that is there for its looks (3D buildings, storms in 3D, water,
 * rain and snow). A phone that can't keep up while the map moves draws less of all of them, instead of each part
 * measuring for itself and the last one giving way for the others. Radar and warnings never ask here.
 *
 *   const budget = frameBudget(map);
 *   const leave = budget.join("rain", (level) => draw(level));   // called at once, and at every change
 *
 * It only looks at times between two pictures in a row while the map is moved: a map at rest draws nothing. A phone
 * starts at "less" and gets everything once it has shown that it can: nobody should see it jerk first.
 */
export type FrameLevel = "full" | "less" | "least";
const LEVELS: readonly FrameLevel[] = ["full", "less", "least"];

/** Under 25 pictures a second is seen as jerking. */
export const SLOW_MS = 40;
/** As quick as this, there is room for more. */
export const QUICK_MS = 20;
/** So many pictures are looked at before anything is decided, about a second's worth. */
export const LOOK_AT = 30;
/** Longer than this wasn't drawing: the page did something else, or the finger rested. */
const PAUSE_MS = 400;

/** The part of MapLibre's map this needs. */
export interface MovingMap {
  on(type: "render", f: () => void): unknown;
  off(type: "render", f: () => void): unknown;
  isMoving(): boolean;
}
export interface FrameBudget {
  readonly level: FrameLevel;
  /** Takes part. Gives back how to leave. */
  join: (name: string, changed: (level: FrameLevel) => void) => () => void;
}

export function makeFrameBudget(map: MovingMap, { now = () => performance.now(), start = "full" }: { now?: () => number; start?: FrameLevel } = {}): FrameBudget {
  const members = new Map<string, (level: FrameLevel) => void>();
  const first = LEVELS.indexOf(start);
  let at = first;
  /** It was too much once: then it stays with less, or it would go up and down for as long as the map moves. */
  let slowed = false;
  let last: number | null = null;
  let times: number[] = [];
  const tell = () => {
    for (const f of [...members.values()]) f(LEVELS[at]!);
  };
  const to = (next: number) => {
    times = [];
    last = null;
    if (next === at) return;
    at = next;
    tell();
  };
  const drawn = () => {
    const t = now();
    const gap = last === null ? null : t - last;
    last = map.isMoving() ? t : null;
    if (last === null || gap === null || gap > PAUSE_MS) return;
    times.push(gap);
    if (times.length < LOOK_AT) return;
    const middle = times.sort((a, b) => a - b)[LOOK_AT >> 1]!;
    if (middle > SLOW_MS) slowed = true;
    to(middle > SLOW_MS ? Math.min(at + 1, LEVELS.length - 1) : middle <= QUICK_MS && !slowed ? Math.max(at - 1, 0) : at);
  };
  return {
    get level() {
      return LEVELS[at]!;
    },
    join(name, changed) {
      if (!members.size) map.on("render", drawn);
      members.set(name, changed);
      changed(LEVELS[at]!);
      return () => {
        if (members.get(name) !== changed) return;
        members.delete(name);
        // One part less: there may be room for the others again.
        slowed = false;
        to(first);
        if (!members.size) map.off("render", drawn);
      };
    },
  };
}

const budgets = new WeakMap<object, FrameBudget>();
/** The one of this map. */
export function frameBudget(map: MovingMap): FrameBudget {
  let b = budgets.get(map);
  if (!b) budgets.set(map, (b = makeFrameBudget(map, { start: window.matchMedia("(pointer: coarse)").matches ? "less" : "full" })));
  return b;
}
