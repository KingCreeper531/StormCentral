/** What is taken from each file of the National Blend and of the HRRR, and how it's kept: as 16-bit whole numbers of `unit`. */

export interface Field {
  id: string;
  /** Left out of updates: the last whole run's will do. */
  whole?: true;
  /** From the HRRR instead of the Blend, moved to the Blend's points. */
  hrrr?: true;
  /** Only for the weather along a drive: not read for a place's forecast, and a run is good without it. */
  drive?: true;
  /** Of the HRRR's four points around each of ours the nearest, not a mean: fog at one of them would disappear in it. */
  nearest?: true;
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
  /** Nothing outside of this is weather, in the units of the forecast: a file that says so is damaged. */
  between: readonly [number, number];
}

/** The last hour of a run. */
export const LAST = 264;
const KELVIN = -273.15;
/** °C, m/s, %, mm of rain in a period, cm of snow, mm of ice. */
const DEGREES = [-90, 65] as const;
const SPEED = [0, 120] as const;
const PERCENT = [0, 100] as const;
const RAIN = [0, 1000] as const;
const SNOW = [0, 500] as const;
const ICE = [0, 500] as const;
const POP = "prob >0.254:prob fcst 255/255";

export const FIELDS: readonly Field[] = [
  { id: "temp", line: "TMP:2 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1, plus: KELVIN, between: DEGREES },
  { id: "dew", whole: true, line: "DPT:2 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1, plus: KELVIN, between: DEGREES },
  { id: "wind", line: "WIND:10 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1, between: SPEED },
  { id: "dir", whole: true, line: "WDIR:10 m above ground:HH hour fcst:", every: 1, until: 48, unit: 1, between: [0, 360] },
  { id: "gust", line: "GUST:10 m above ground:HH hour fcst:", every: 1, until: LAST, unit: 0.1, between: SPEED },
  { id: "wind80", whole: true, line: "WIND:80 m above ground:HH hour fcst:", every: 1, until: 48, unit: 0.1, between: SPEED },
  { id: "cloud", line: "TCDC:surface:HH hour fcst:", every: 1, until: LAST, unit: 1, between: PERCENT },
  { id: "vis", whole: true, line: "VIS:surface:HH hour fcst:", every: 1, until: 48, unit: 10, between: [0, 300_000] },
  { id: "rain1", line: "APCP:surface:H-1-HH hour acc fcst:", every: 1, until: LAST, unit: 0.1, between: RAIN },
  { id: "rain6", line: "APCP:surface:H-6-HH hour acc fcst:", every: 6, until: LAST, unit: 0.1, between: RAIN },
  { id: "pop1", line: `APCP:surface:H-1-HH hour acc fcst:${POP}`, every: 1, until: 48, unit: 1, between: PERCENT },
  { id: "pop6", line: `APCP:surface:H-6-HH hour acc fcst:${POP}`, every: 6, until: LAST, unit: 1, between: PERCENT },
  { id: "snow1", line: "ASNOW:surface:H-1-HH hour acc fcst:", every: 1, until: 48, unit: 0.1, times: 100, between: SNOW },
  { id: "snow6", line: "ASNOW:surface:H-6-HH hour acc fcst:", every: 6, until: LAST, unit: 0.1, times: 100, between: SNOW },
  { id: "ice1", line: "FICEAC:surface:H-1-HH hour acc fcst:", every: 1, until: 48, unit: 0.1, between: ICE },
  { id: "ice6", line: "FICEAC:surface:H-6-HH hour acc fcst:", every: 6, until: LAST, unit: 0.1, between: ICE },
  { id: "storm1", line: "TSTM:surface:H-1-HH hour acc fcst:probability forecast", every: 1, until: 36, unit: 1, between: PERCENT },
  { id: "storm6", line: "TSTM:surface:H-6-HH hour acc fcst:probability forecast", every: 6, until: LAST, unit: 1, between: PERCENT },
  { id: "high", line: "TMAX:2 m above ground:H-12-HH hour max fcst:", every: 6, until: LAST, unit: 0.1, plus: KELVIN, between: DEGREES },
  { id: "low", line: "TMIN:2 m above ground:H-12-HH hour min fcst:", every: 6, until: LAST, unit: 0.1, plus: KELVIN, between: DEGREES },
];

/** NOAA's 3 km model: what it adds is mostly wind and gusts, for today and tomorrow. */
export const HRRR_FIELDS: readonly Field[] = [
  { id: "hrrr-temp", hrrr: true, line: "TMP:2 m above ground:HH hour fcst:", every: 1, until: 48, unit: 0.1, plus: KELVIN, between: DEGREES },
  { id: "hrrr-wind", hrrr: true, line: "WIND:10 m above ground:H-1-HH hour max fcst:", every: 1, until: 48, unit: 0.1, between: SPEED },
  { id: "hrrr-gust", hrrr: true, line: "GUST:surface:HH hour fcst:", every: 1, until: 48, unit: 0.1, between: SPEED },
];

/** For the weather along a drive, with FORECAST_DRIVE=1: the chances (%) of snow, freezing rain and sleet, and the HRRR's visibility, which sees more of the fog. */
export const DRIVE_FIELDS: readonly Field[] = [
  { id: "snow-chance", drive: true, line: "PTYPE:surface:HH hour fcst:prob >=5 <7:prob fcst 1/1", every: 1, until: 48, unit: 1, between: PERCENT },
  { id: "freezing-chance", drive: true, line: "PTYPE:surface:HH hour fcst:prob >=3 <4:prob fcst 1/1", every: 1, until: 48, unit: 1, between: PERCENT },
  { id: "sleet-chance", drive: true, line: "PTYPE:surface:HH hour fcst:prob >=8 <9:prob fcst 1/1", every: 1, until: 48, unit: 1, between: PERCENT },
  { id: "hrrr-vis", drive: true, hrrr: true, nearest: true, line: "VIS:surface:HH hour fcst:", every: 1, until: 48, unit: 10, between: [0, 300_000] },
];

/** How a period is written: "18-24", but whole days as "1-2 day" are never asked for. */
export const lineFor = (f: Field, hour: number) => f.line.replace("HH", String(hour)).replace(/H-(\d+)/, (_, n) => String(hour - Number(n)));
