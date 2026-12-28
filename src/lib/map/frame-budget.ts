/**
 * One budget of drawing time for everything on a map that is there for its looks (3D buildings, storms in 3D, water,
 * rain and snow). A phone that can't keep up while the map moves draws less of all of them, instead of each part
 * measuring for itself and the last one giving way for the others. Radar and warnings never ask here.
 *
 *   const budget = frameBudget(map);
 *   const leave = budget.join("rain", (level) => draw(level));   // called at once, and at every change
 *
 * It only looks at times between two pictures in a row while the map is moved: a map at rest draws nothing. A phone
 * starts at "less" and gets everything once it has shown that it can: nobody should see it jerk first. Nothing changes
 * under a finger: a new step comes when the map rests. What was too much is tried again after a quiet moment, and each
 * time it is too much again that takes twice as long.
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

/** A map at rest for so long gets the next step up again. */
export const QUIET_MS = 15_000;

/** The part of MapLibre's map this needs. */
export interface MovingMap {
  on(type: "render" | "moveend", f: () => void): unknown;
  off(type: "render" | "moveend", f: () => void): unknown;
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
  /** It was too much once: the picture times of a movement alone don't bring it back, or it would go up and down for as long as the map moves. */
  let slowed = false;
  let quiet = QUIET_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The step the movement has shown to be right. */
  let next = first;
  let last: number | null = null;
  let times: number[] = [];
  const settle = () => {
    clearTimeout(timer);
    if (next !== at) {
      at = next;
      for (const f of [...members.values()]) f(LEVELS[at]!);
    }
    if (at > first && members.size) timer = setTimeout(again, quiet);
  };
  const again = () => {
    if (map.isMoving()) return;
    next = Math.max(first, at - 1);
    settle();
  };
  const to = (step: number) => {
    times = [];
    if (step > next) {
      if (slowed) quiet *= 2;
      slowed = true;
    }
    next = step;
    if (!map.isMoving()) settle();
  };
  const drawn = () => {
    const t = now();
    const gap = last === null ? null : t - last;
    last = map.isMoving() ? t : null;
    // One step for each movement: the times after it are still those of the old one.
    if (last === null || gap === null || gap > PAUSE_MS || next !== at) return;
    times.push(gap);
    if (times.length < LOOK_AT) return;
    const middle = times.sort((a, b) => a - b)[LOOK_AT >> 1]!;
    to(middle > SLOW_MS ? Math.min(at + 1, LEVELS.length - 1) : middle <= QUICK_MS && !slowed ? Math.max(at - 1, 0) : at);
  };
  return {
    get level() {
      return LEVELS[at]!;
    },
    join(name, changed) {
      if (!members.size) {
        map.on("render", drawn);
        map.on("moveend", settle);
      }
      members.set(name, changed);
      changed(LEVELS[at]!);
      return () => {
        if (members.get(name) !== changed) return;
        members.delete(name);
        // One part less: there may be room for the others again.
        slowed = false;
        quiet = QUIET_MS;
        times = [];
        last = null;
        next = first;
        if (!map.isMoving()) settle();
        if (members.size) return;
        clearTimeout(timer);
        map.off("render", drawn);
        map.off("moveend", settle);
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
