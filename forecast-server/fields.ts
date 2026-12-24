/** What is taken from each file of the National Blend and of the HRRR, and how it's kept: as 16-bit whole numbers of `unit`. */

export interface Field {
  id: string;
  /** From the HRRR instead of the Blend, moved to the Blend's points. */
  hrrr?: true;
  /** Its line in the index (.idx), from the name on; HH stands for the file's hour and H-n for n hours before it. */
  line: string;
  /** The files that are read: those at every `every`th hour of the day (UTC), up to and with hour `until`. */
  every: number;
  until: number;
  /** One kept step, in the units of the forecast (°C, m/s, mm, cm, %, °, m, J/kg). */
  unit: number;
  /** From NOAA's units: value × `times` + `plus`. */
  times?: number;
  plus?: number;
}

/** The last hour of a run. */
export const LAST = 264;
const KELVIN = -273.15;
const POP = "prob >0.254:prob fcst 255/255";

export const FIELDS: readonly Field[] = [
  { id: "temp", line: "TMP:2 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1, plus: KELVIN },
  { id: "dew", line: "DPT:2 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1, plus: KELVIN },
  { id: "wind", line: "WIND:10 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1 },
  { id: "dir", line: "WDIR:10 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 1 },
  { id: "gust", line: "GUST:10 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1 },
  { id: "wind80", line: "WIND:80 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1 },
  { id: "cloud", line: "TCDC:surface:HH hour fcst:", every: 1, until: LAST, unit: 1 },
  { id: "cape", line: "CAPE:surface:HH hour fcst:", every: 1, until: LAST, unit: 10 },
  { id: "vis", line: "VIS:surface:HH hour fcst:", every: 1, until: 72, unit: 10 },
  { id: "rain1", line: "APCP:surface:H-1-HH hour acc fcst:", every: 1, until: LAST, unit: 0.1 },
  { id: "rain6", line: "APCP:surface:H-6-HH hour acc fcst:", every: 6, until: LAST, unit: 0.1 },
  { id: "pop1", line: `APCP:surface:H-1-HH hour acc fcst:${POP}`, every: 1, until: 48, unit: 1 },
  { id: "pop6", line: `APCP:surface:H-6-HH hour acc fcst:${POP}`, every: 6, until: LAST, unit: 1 },
  { id: "pop12", line: `APCP:surface:H-12-HH hour acc fcst:${POP}`, every: 6, until: LAST, unit: 1 },
  { id: "snow1", line: "ASNOW:surface:H-1-HH hour acc fcst:", every: 1, until: 48, unit: 0.1, times: 100 },
  { id: "snow6", line: "ASNOW:surface:H-6-HH hour acc fcst:", every: 6, until: LAST, unit: 0.1, times: 100 },
  { id: "ice1", line: "FICEAC:surface:H-1-HH hour acc fcst:", every: 1, until: 48, unit: 0.1 },
  { id: "ice6", line: "FICEAC:surface:H-6-HH hour acc fcst:", every: 6, until: LAST, unit: 0.1 },
  { id: "storm1", line: "TSTM:surface:H-1-HH hour acc fcst:probability forecast", every: 1, until: 36, unit: 1 },
  { id: "storm6", line: "TSTM:surface:H-6-HH hour acc fcst:probability forecast", every: 6, until: LAST, unit: 1 },
  { id: "high", line: "TMAX:2 m above ground:H-12-HH hour max fcst:", every: 6, until: LAST, unit: 0.1, plus: KELVIN },
  { id: "low", line: "TMIN:2 m above ground:H-12-HH hour min fcst:", every: 6, until: LAST, unit: 0.1, plus: KELVIN },
];

/** NOAA's 3 km model: what it adds is mostly wind and gusts, for today and tomorrow. */
export const HRRR_FIELDS: readonly Field[] = [
  { id: "hrrr-temp", hrrr: true, line: "TMP:2 m above ground:HH hour fcst:", every: 1, until: 48, unit: 0.1, plus: KELVIN },
  { id: "hrrr-wind", hrrr: true, line: "WIND:10 m above ground:H-1-HH hour max fcst:", every: 1, until: 48, unit: 0.1 },
  { id: "hrrr-gust", hrrr: true, line: "GUST:surface:HH hour fcst:", every: 1, until: 48, unit: 0.1 },
];

/** How a period is written: "18-24", but whole days as "1-2 day" are never asked for. */
export const lineFor = (f: Field, hour: number) => f.line.replace("HH", String(hour)).replace(/H-(\d+)/, (_, n) => String(hour - Number(n)));
