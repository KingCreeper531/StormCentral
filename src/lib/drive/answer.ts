/** What the drive server (drive-server/) tells the app. Only the app's own server hears it; the page gets lib/drive/trip.ts's. */
export interface DriveAnswer {
  seconds: number;
  km: number;
  roads: [ref: string, km: number][];
  off: [from: number, to: number];
  /** latitude, longitude, seconds, km */
  line: [number, number, number, number][];
  /** Names of the closures the quickest way would have used (closures.ts). */
  around: string[];
  /** Places along the way, one each 10 minutes: which point of `line`, and the time zone there. */
  places: { at: number; zone: string }[];
  /** Null without a recent run. */
  weather: {
    /** When the newest run in use began (epoch ms). */
    run: number;
    /** For each time of leaving, an hour apart from the one asked for on, the bits of each place (kinds.ts). */
    kinds: number[][];
    /** For the time asked for: the temperature at each place (°C). */
    temp: (number | null)[];
  } | null;
}

/** So many times of leaving are looked at, an hour apart. */
export const DEPARTURES = 13;
