/**
 * One budget of drawing time for everything on a map that is there for its looks (3D buildings, storms in 3D, water,
 * rain and snow). A phone that can't keep up while the map moves draws less of all of them, instead of each part
 * measuring for itself and the last one giving way for the others. Radar and warnings never ask here.
 *
 *   const budget = frameBudget(map);
 *   const leave = budget.join("rain", (level) => draw(level));   // called at once, and at every change
 *
 * It only looks at times between two pictures in a row while the map is moved: a map at rest draws nothing.
 */
export type FrameLevel = "full" | "less" | "least";
const LEVELS: readonly FrameLevel[] = ["full", "less", "least"];

/** Under 25 pictures a second is seen as jerking. */
export const SLOW_MS = 40;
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

export function makeFrameBudget(map: MovingMap, now: () => number = () => performance.now()): FrameBudget {
  const members = new Map<string, (level: FrameLevel) => void>();
  let at = 0;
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
    // Never back up by itself: it would go up and down for as long as the map moves.
    to(middle > SLOW_MS ? Math.min(at + 1, LEVELS.length - 1) : at);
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
        // One part less: there may be room for all of the others again.
        to(0);
        if (!members.size) map.off("render", drawn);
      };
    },
  };
}

const budgets = new WeakMap<object, FrameBudget>();
/** The one of this map. */
export function frameBudget(map: MovingMap): FrameBudget {
  let b = budgets.get(map);
  if (!b) budgets.set(map, (b = makeFrameBudget(map)));
  return b;
}
