/**
 * One storm, one entry. Where radars overlap each lists the storm under a name of its own, a few kilometers apart, so a
 * place had it on its way twice, and a notification told of "another storm" that was the same one.
 *
 * Counted on days of 2022 to 2026 (112,210 strong cells with another radar's near): the two entries lie 2 to 5 km apart most often, their directions 4 to 7 degrees (nine of ten under 40).
 * With a third radar as the judge, about 5 of 100 pairs at 8 km are two storms after all, and twice as many at 11 km, or
 * where the directions differ by more than 45 degrees.
 */
import { cellHeading } from "./feeds/cell-track";
import type { StormCell } from "./feeds/storm-cells";
import { haversineKm } from "./geo";
import { placeNow } from "./rotation-rule";

/** This near each other, where both are at the same moment, two radars' entries are one storm. */
export const SAME_KM = 8;
/** Unless they go different ways by more than this, degrees. */
const SAME_WAY = 45;

const turnedBy = (a: StormCell, b: StormCell) => (a.motion && b.motion ? Math.abs(((cellHeading(a.motion) - cellHeading(b.motion) + 540) % 360) - 180) : 0);

/** The storms among these cells: the entries of each. The nearest pairs are joined first; two that one radar tells apart stay two, whatever another makes of them. */
export function oneEach(cells: readonly StormCell[], now: number): StormCell[][] {
  const at = cells.map((c) => placeNow(c, now));
  const pairs: [number, number, number][] = [];
  cells.forEach((a, i) => {
    for (let j = i + 1; j < cells.length; j++) {
      const b = cells[j]!;
      // A degree of latitude is 111 km: most pairs are out without the sines.
      if (a.radar === b.radar || Math.abs(at[i]!.lat - at[j]!.lat) * 111 > SAME_KM) continue;
      const km = haversineKm(at[i]!, at[j]!);
      if (km <= SAME_KM && turnedBy(a, b) <= SAME_WAY) pairs.push([km, i, j]);
    }
  });
  const group = cells.map((c) => [c]);
  for (const [, i, j] of pairs.sort((x, y) => x[0] - y[0])) {
    const [a, b] = [group[i]!, group[j]!];
    if (a === b || a.some((x) => b.some((y) => x.radar === y.radar))) continue;
    // In a chain of three the ends may be too far apart to be one.
    if (a.some((x) => b.some((y) => haversineKm(placeNow(x, now), placeNow(y, now)) > SAME_KM))) continue;
    a.push(...b);
    group.forEach((g, k) => g === b && (group[k] = a));
  }
  return [...new Set(group)];
}
