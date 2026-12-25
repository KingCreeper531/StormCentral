/** The colours of a decoded sweep. By themselves, as they bring Pro's scales along: the map's layer (sweep-layer.ts) is on every radar and gets them ready made. */
import { scaleColor, type ValueScale } from "../scales";
import type { Sweep } from "./sweep";

/** Colour every raw level through a value → colour function (levels with no value stay clear). */
export function levelColors(table: Float32Array, color: (value: number) => [number, number, number] | null): Uint8Array {
  const out = new Uint8Array(table.length * 4);
  for (let i = 0; i < table.length; i++) {
    const v = table[i]!;
    if (Number.isNaN(v)) continue;
    const c = color(v);
    if (!c) continue;
    out[i * 4] = c[0];
    out[i * 4 + 1] = c[1];
    out[i * 4 + 2] = c[2];
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** A sweep's colour per raw level on a scale, range-folded gates in the scale's flag colour. */
export function sweepColors(sweep: Pick<Sweep, "table" | "special">, scale: ValueScale & { clearBelow?: boolean }): Uint8Array {
  const colors = levelColors(sweep.table, (v) => scaleColor(scale, v));
  const rf = scale.special?.[0];
  if (rf) {
    const n = parseInt(rf.color.slice(1), 16);
    for (const sp of sweep.special) colors.set([(n >> 16) & 255, (n >> 8) & 255, n & 255, 255], sp.level * 4);
  }
  return colors;
}
