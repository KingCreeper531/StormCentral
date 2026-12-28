/**
 * Climate context from NOAA's Applied Climate Information System (ACIS), the
 * source behind NWS climate pages: official 1991–2020 daily normals and the
 * record high, record low and wettest day for every calendar date, at the
 * nearest long-record station (a threaded NWS climate site where one exists,
 * which joins a city's older and newer stations into one record).
 *
 * The table has 366 slots indexed by month and day (Feb 29 included), so
 * any date maps to the same slot every year.
 */


export const NORMALS_FROM = 1991;

export interface ClimateTable {
  /** "Pittsburgh Area", "BURBANK VALLEY PUMP PLANT" … */
  station: string;
  lat: number;
  lon: number;
  distanceKm: number;
  /** First and last year of the station's record. */
  recordYears: [number, number];
  normalYears: [number, number];
  /** Each array has 366 entries (see `climateSlot`); null where there is no data. °C and mm. */
  hi: (number | null)[];
  lo: (number | null)[];
  /** Normal precipitation per day (mm): sum the slots for a month total. */
  precip: (number | null)[];
  recHi: (number | null)[];
  recHiYear: (number | null)[];
  recLo: (number | null)[];
  recLoYear: (number | null)[];
  recPrecip: (number | null)[];
  recPrecipYear: (number | null)[];
}

// ─── ACIS ───────────────────────────────────────────────────────────────────

export interface AcisStation {
  name: string;
  /** Station id for StnData: the threaded id ("PITthr") when tried, else the station's own. */
  sid: string;
  /** FAA/WBAN-style id (sid type 3), used to try the threaded record: "PIT". */
  faa: string | null;
  lat: number;
  lon: number;
  distanceKm: number;
  start: string;
  end: string;
}

/** Whether the table has the normal temperatures: ACIS can fail to send them while it sends the records. */
export const hasNormals = (c: ClimateTable) => c.hi.some((v) => v != null);
