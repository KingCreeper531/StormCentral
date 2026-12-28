/**
 * What the ground is like right now, as the server tells it (lib/server/living.ts) and the map draws it: snow lying on
 * it, rain that fell on it, how green it is, and which rivers are high. Every part has its own time and its own limit.
 * One that is older isn't shown: the map then looks as it does without that part.
 */

import { COLUMNS, FAR_WIDTHS, ROWS } from "./area";

export const PARTS = ["snow", "wet", "green"] as const;
export type Part = (typeof PARTS)[number];

const HOUR = 3_600_000;
/** How old each part may be. Each is a little more than it gets when its source is on time. */
export const LIMITS: Readonly<Record<Part | "rivers", number>> = {
  // NOAA promises an analysis a day and makes more on some, each six to nine hours after the time it is of: up to 33 hours old before the next.
  snow: 36 * HOUR,
  // The last six hours, new every hour.
  wet: 3 * HOUR,
  // Eight days of satellite pictures, new every day. Plants don't turn overnight.
  green: 10 * 24 * HOUR,
  // The newest reading. Each gauge's own may be GAUGE_MS old.
  rivers: 1.5 * HOUR,
};

/** How high a river is at a gauge, by the National Weather Service's own stages for it. */
export const LEVELS = ["action", "minor", "moderate", "major"] as const;
export type Level = (typeof LEVELS)[number];

/** A gauge that hasn't said anything for this long says nothing about now. Most tell every hour or oftener. */
export const GAUGE_MS = 3 * HOUR;
/** So far up and down the river its stretch goes (scripts/living/make-rivers.ts). */
export const REACH_MILES = 5;

export interface Living {
  /** When each picture is of. Null: there's none, or none that is new enough. */
  snow: number | null;
  wet: number | null;
  green: number | null;
  /** Stretches of high rivers, packed (unpackLine). Those that aren't in it are at their usual level, or nobody measures them. */
  /** `time`: the newest reading of any high gauge, by which one knows that they still tell. `oldest`: the oldest of those that are drawn. */
  rivers: { time: number; oldest: number; high: Partial<Record<Level, number[][]>> } | null;
}

/** The pages inside the Android and desktop apps ask the website: its 5 MB of pictures aren't in the apps, and NOAA is asked once for everybody (next.config.ts). */
const FROM = process.env.NEXT_PUBLIC_LIVING_FROM ?? "";
export const LIVING_URL = `${FROM}/api/living`;
export const STILL_URL = `${FROM}/living`;
export const fresh = (part: Part | "rivers", time: number | null | undefined, now: number): time is number => time != null && now - time < LIMITS[part] && time - now < HOUR;

/** The widths each picture is made in: nobody can ask for others, as each is work for the server. */
export const WIDTHS: Readonly<Record<Part, readonly number[]>> = { snow: FAR_WIDTHS, wet: [1024], green: [256] };
/** A picture's name says what it is of, so what is behind it never changes. `size`: the width of the whole country, or "near-3-4". */
export const pictureName = (part: Part, time: number, size: number | string) => `${part}-${time / 1000}-${size}.png`;
export function readPictureName(name: string): { part: Part; time: number; width: number | null; piece: [column: number, row: number] | null } | null {
  const m = /^(snow|wet|green)-([1-9]\d{9})-(?:([1-9]\d{2,3})|near-(\d|1\d)-(\d))\.png$/.exec(name);
  if (!m) return null;
  const [part, width, column] = [m[1] as Part, m[3] ? Number(m[3]) : null, m[4] ? Number(m[4]) : null];
  if (width != null ? !WIDTHS[part].includes(width) : part !== "snow" || column! >= COLUMNS || Number(m[5]) >= ROWS) return null;
  return { part, time: Number(m[2]) * 1000, width, piece: column != null ? [column, Number(m[5])] : null };
}

/** Whole numbers, ten thousandths of a degree: the first point, then the steps to each next one. */
export function unpackLine(packed: readonly number[]): [lon: number, lat: number][] {
  const out: [number, number][] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i + 1 < packed.length; i += 2) {
    x += packed[i]!;
    y += packed[i + 1]!;
    out.push([x / 1e4, y / 1e4]);
  }
  return out;
}
