/** What the hourly job writes and the app reads (outlook/main.ts, lib/feeds/auto-outlook.ts). Numbers only: the words are the app's, in the person's language. */

/** Low, middle and high: a tenth of the area is below the first, a tenth above the last. */
export type Spread = [number, number, number];

/** Where in a state: a compass part, "middle", or "all" for most of it. */
export type StatePart = "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "nw" | "middle" | "all";

export interface BalloonCheck {
  /** "Norman, OK" */
  name: string;
  /** When it's valid (ISO). */
  time: string;
  /** From the area's edge; 0 inside. */
  km: number;
  /** What it measured, and what the model had said for that place and hour: mixed-layer CAPE (J/kg), ground dew point (°C), wind difference up to 6 km (m/s). */
  measured: { cape: number; dew: number; shear: number };
  model: { cape: number; dew: number; shear: number };
}

export interface AutoArea {
  id: string;
  /** One ring, [lon, lat]. */
  ring: [number, number][];
  km2: number;
  /** The states it covers, most first. */
  states: { code: string; part: StatePart }[];
<<<<<<< HEAD
  /** Tested chance of at least one such report inside the area in the window, 0 to 1. */
  chance: { any: number; tornado: number; hail: number; wind: number };
=======
  /** Chance of at least one such report inside the area in the window, 0 to 1. Only `any` is good enough to show as a number; the kinds are for their order. */
  chance: { any: number; tornado: number; hail: number; wind: number };
  /** The same for one place in it, within 40 km (25 miles): the middle square's and the likeliest one's. */
  place: { middle: number; most: number };
>>>>>>> origin/main
  air: {
    /** Mixed-layer CAPE, J/kg. */
    cape: Spread;
    /** Mixed-layer CIN, J/kg (0 or less). */
    cin: Spread;
    /** Wind difference between the ground and 6 km, m/s. */
    shear: Spread;
    /** Storm-relative helicity up to 1 km, m²/s². */
    spin: Spread;
    /** Cloud base (lifted condensation level), m. */
    base: Spread;
    /** 2 m dew point, °C. */
    dew: Spread;
  };
  model: {
    /** Share of the area with a model storm within 40 km in the window. */
    storms: number;
    /** Hours (ISO) from the first to the last of the model's strong storms in the area; null without any. */
    from: string | null;
    to: string | null;
    /** Strongest wind near the ground in the hours, m/s. */
    wind: number;
    /** How storms would move: m/s, and the direction they head to, degrees. */
    motion: { speed: number; to: number };
  };
  /** On the radar when it was written: squares of 18 km with a storm of 50 dBZ or more, and the largest hail it estimates, mm. */
  radar: { strong: number; hail: number };
  balloon: BalloonCheck | null;
  /** Weather stations in the area against the model for that hour: middle difference (measured minus model), °C. */
  stations: { count: number; time: string; temp: number; dew: number } | null;
}

export interface AutoOutlook {
  v: 1;
  /** The HRRR run it's made from (ISO). */
  run: string;
  /** When it was written (ISO). */
  made: string;
  /** Time of the radar mosaic (ISO). */
  radar: string;
  /** The hours it's about (ISO). */
  from: string;
  to: string;
  areas: AutoArea[];
}
