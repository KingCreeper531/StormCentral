/**
 * What the weather along a drive can be, as the server beside the app tells it (drive-server/weather.ts): one bit each,
 * because a trip has some 35 places and 13 times to leave. Worst first where they're ranked (`WEIGHT`).
 */
export const KINDS = {
  /** The chance of freezing rain or sleet is high there and then. */
  iceLikely: 1,
  /** A little ice in the forecast within 25 km, or some chance of it. */
  icePossible: 2,
  /** Snow that can take away the view. */
  snow: 4,
  /** Some snow, mostly light. */
  someSnow: 8,
  fog: 16,
  gusts: 32,
  heavyRain: 64,
  rain: 128,
  thunder: 256,
} as const;
export type Kind = keyof typeof KINDS;

/** For a place and an hour the forecast doesn't reach, or doesn't have. */
export const NO_FORECAST = -1;

/** How bad each is for driving, to find the worst part and to hold two times of leaving against each other. */
export const WEIGHT: Record<Kind, number> = { iceLikely: 6, snow: 5, icePossible: 4, thunder: 4, fog: 3, gusts: 3, heavyRain: 2, someSnow: 1, rain: 0.5 };

export const kindsOf = (bits: number): Kind[] => (bits > 0 ? (Object.keys(WEIGHT) as Kind[]).filter((k) => bits & KINDS[k]) : []);
export const weigh = (bits: number): number => kindsOf(bits).reduce((n, k) => n + WEIGHT[k], 0);
