/** The waves' scale and heights in words: for its legend and a buoy's card. */
import { numberFormat } from "./intl";
import { convertHeight, type HeightUnit } from "./weather/units";
import { WAVE_STOPS } from "./marine";

/** Heights labelled on the legend (m). */
export const WAVE_LEGEND_M = [0, 1, 2, 3, 4, 6, 9] as const;
/** Where a stop sits on the legend bar (0–1): stops are evenly spaced, so the busy low end isn't squeezed. */
export const waveStopAt = (m: number) => Math.max(0, WAVE_STOPS.findIndex(([s]) => s === m)) / (WAVE_STOPS.length - 1);
/** A CSS gradient of the scale, for the legend bar. */
export const WAVE_GRADIENT = `linear-gradient(to right, ${WAVE_STOPS.map(([m, c]) => `${c} ${(waveStopAt(m) * 100).toFixed(1)}%`).join(", ")})`;
/** Wave heights need a decimal the app's general height format (whole feet or metres) doesn't give: "1.6 m", "5.2 ft". */
export function formatWaveHeight(m: number | null | undefined, unit: HeightUnit, withUnit = true): string {
  if (m == null || !Number.isFinite(m)) return "—";
  return `${numberFormat(1).format(convertHeight(m, unit))}${withUnit ? ` ${unit}` : ""}`;
}
/** A legend tick in the person's unit, whole numbers: 0, 3, 7, 10 ft or 0, 1, 2, 3 m. */
export const waveTick = (m: number, unit: HeightUnit) => numberFormat(0).format(convertHeight(m, unit));
