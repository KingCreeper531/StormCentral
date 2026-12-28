/**
 * One budget of drawing time for everything on a map that is there for its looks (3D buildings, storms in 3D, water,
 * rain and snow). A phone that can't keep up while the map moves draws less of all of them, instead of each part
 * measuring for itself and the last one giving way for the others. Radar and warnings never ask here.
 *
 *   const budget = frameBudget(map);
 *   const leave = budget.join("rain", (level) => draw(level));   // called at once, and at every change
 *
 * What costs the most gives way first: 3D terrain says with `giveFirst` how many steps it has, and only when it has
 * taken all of them do the others get less.
 *
 * It only looks at times between two pictures in a row while the map is moved: a map at rest draws nothing. What it
 * finds is done once the map rests, as every step makes MapLibre paint or sort a lot anew, which is seen in the middle
 * of a movement. A phone starts at "less" and gets everything once it has shown that it can: nobody should see it jerk
 * first. What was taken away comes back a step at a time after a quiet while, and later each time it was too much again.
 */
export type FrameLevel = "full" | "less" | "least";
const LEVELS: readonly FrameLevel[] = ["full", "less", "least"];

/** Under 25 pictures a second is seen as jerking. */
export const SLOW_MS = 40;
/** As quick as this, there is room for more. */
export const QUICK_MS = 20;
/** So many pictures are looked at before anything is decided, about a second's worth. */
export const LOOK_AT = 30;
/** Or this many, where they alone took longer than LOOK_MS: a phone that jerks draws few in a swipe. */
const LOOK_AT_LEAST = 8;
const LOOK_MS = 1_200;
/** Slower than this, two steps at once. */
export const VERY_SLOW_MS = 2 * SLOW_MS;
/** The map is at rest when nothing has moved it for this long: between two swipes it isn't. */
export const REST_MS = 250;
/** So long a map has to rest before it gets a step back, the first time and at most. */
export const QUIET_MS = 15_000;
const QUIET_MAX_MS = 4 * 60_000;
/** Longer than this wasn't drawing: the page did something else, or the finger rested. */
const PAUSE_MS = 400;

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
  /** Takes part as what gives way before all others, in `steps` steps. It's told how many of them it has to give. */
  giveFirst: (name: string, steps: number, changed: (given: number) => void) => () => void;
}

export function makeFrameBudget(map: MovingMap, { now = () => performance.now(), start = "full" }: { now?: () => number; start?: FrameLevel } = {}): FrameBudget {
  const members = new Map<string, (level: FrameLevel) => void>();
  const givers = new Map<string, { steps: number; changed: (given: number) => void }>();
  const first = LEVELS.indexOf(start);
  let at = first;
  let given = 0;
  /** It was too much once: then it stays with less, or it would go up and down for as long as the map moves. */
  let slowed = false;
  let quiet = QUIET_MS;
  /** Steps to go once the map rests: down, or up when negative. */
  let due = 0;
  let last: number | null = null;
  let times: number[] = [];
  let resting: ReturnType<typeof setTimeout> | undefined;
  const steps = () => Math.max(0, ...[...givers.values()].map((g) => g.steps));
  const to = (level: number, give: number) => {
    const [levelChanged, givenChanged] = [level !== at, give !== given];
    at = level;
    given = give;
    if (givenChanged) for (const g of [...givers.values()]) g.changed(Math.min(given, g.steps));
    if (levelChanged) for (const f of [...members.values()]) f(LEVELS[at]!);
  };
  const down = () => (given < steps() ? to(at, given + 1) : to(Math.min(at + 1, LEVELS.length - 1), given));
  /** `least`: the level the others don't go above. */
  const up = (least: number) => (at > least ? to(at - 1, given) : to(at, Math.max(given - 1, 0)));
  const quietly = () => {
    if (at <= first && !given) return;
    resting = setTimeout(() => {
      if (map.isMoving()) return;
      up(first);
      quietly();
    }, quiet);
  };
  const rested = () => {
    if (map.isMoving()) return;
    // What was measured until now is of a map that drew more, or less.
    if (due) times = [];
    if (due > 0) quiet = slowed ? Math.min(quiet * 2, QUIET_MAX_MS) : quiet;
    if (due > 0) slowed = true;
    for (; due > 0; due--) down();
    if (due < 0) up(0);
    due = 0;
    quietly();
  };
  const ended = () => {
    clearTimeout(resting);
    last = null;
    resting = setTimeout(rested, REST_MS);
  };
  const drawn = () => {
    const t = now();
    const gap = last === null ? null : t - last;
    last = map.isMoving() ? t : null;
    if (last === null) return;
    clearTimeout(resting);
    if (gap === null || gap > PAUSE_MS) return;
    times.push(gap);
    if (times.length < (times.reduce((sum, ms) => sum + ms, 0) > LOOK_MS ? LOOK_AT_LEAST : LOOK_AT)) return;
    const middle = times.sort((a, b) => a - b)[times.length >> 1]!;
    times = [];
    if (middle > SLOW_MS) due = Math.max(due, middle > VERY_SLOW_MS ? 2 : 1);
    else if (middle <= QUICK_MS && !slowed && due <= 0) due = -1;
  };
  const listen = () => {
    if (members.size + givers.size) return;
    map.on("render", drawn);
    map.on("moveend", ended);
  };
  const left = () => {
    // One part less: there may be room for the others again.
    slowed = false;
    due = 0;
    quiet = QUIET_MS;
    clearTimeout(resting);
    to(first, 0);
    if (members.size + givers.size) return;
    map.off("render", drawn);
    map.off("moveend", ended);
  };
  return {
    get level() {
      return LEVELS[at]!;
    },
    join(name, changed) {
      listen();
      members.set(name, changed);
      changed(LEVELS[at]!);
      return () => {
        if (members.get(name) !== changed) return;
        members.delete(name);
        left();
      };
    },
    giveFirst(name, steps, changed) {
      listen();
      const me = { steps, changed };
      givers.set(name, me);
      changed(Math.min(given, steps));
      return () => {
        if (givers.get(name) !== me) return;
        givers.delete(name);
        left();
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
