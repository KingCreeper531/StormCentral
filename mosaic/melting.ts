import { DIRECTIONS } from "./area";
import { KMS, strongestNear } from "./likely";
import { PER_KM, QUARTERS, type Judged } from "./rain";

/**
 * Snow that melts on its way down gets a skin of water, and for the few hundred metres until it's rain it shines on radar
 * like much heavier rain. A beam that looks into that layer shows moderate rain as a storm, in a ring around the radar.
 *
 * Seen on learning moments of all seasons: echo of 45 dBZ and more where neither of NOAA's maps had 40 lay mostly 250 to
 * 750 m under the 0 degree level, its drops were less alike (0.94, in storms 0.98) and it ended low (at 19,000 ft, storms at
 * 36,000). In it 147 rain gauges under echo of 30 dBZ and more measured 3.8 mm an hour where the echo meant 5.9; with this it
 * means about 4. High clouds alone don't make a storm: behind a line of storms, or far from the radar, rain falls from
 * under tops of 31,000 ft, and what gives it away is the next beam, which finds only 20 to 25 dBZ of snow above the layer.
 * It's taken off by how surely it's the melting layer, and never off snow, which is above it, off weak echo
 * or off a tall storm.
 */
const share = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** How surely the beam is in the melting layer, 0 to 1. `over`: km above the 0 degree level; `alike`: correlation; `top`: 1,000 ft; `above`: the strongest echo of the next beam here, dBZ, where there is one. */
export function melts(over: number, alike: number, top: number, above = Infinity): number {
  if (Number.isNaN(over)) return 0;
  const height = share(over, -1.6, -0.9) * (1 - share(over, 0.1, 0.6));
  // Snow can melt with drops that look alike. Under a top of 20,000 ft echo that strong is still 7 dB too much, but the
  // higher it goes, the more of it is a storm.
  const mixed = Math.max(0.85 - 0.5 * share(top, 18, 24), 1 - share(alike, 0.965, 0.985));
  return height * mixed * (1 - share(top, 26, 32) * share(above, 28, 36));
}

/** How much too strong echo is in the middle of it, dB. Weak echo isn't: under 30 dBZ gauges measured more rain than it stands for. */
const tooStrong = (dbz: number) => share(dbz, 25, 32) * (3 + 0.2 * (dbz - 30));

/** The echo without the melting layer's shine. `dbz` is on the grid of rain.ts, changed in place. Without a forecast nobody knows the 0 degree level, and it stays. */
export function withoutShine(dbz: Float32Array, { evidence: x }: Judged): Float32Array {
  const { zero, high, cc4, topx4, m1Up, beam } = x;
  if (!zero || !high || !topx4) return dbz;
  // Nothing at all under a high top: then that beam is missing here, and it stays a storm. So it does where the map's own beam is a higher one.
  const aboveIt = (i: number) => {
    const most = m1Up && !beam![i] ? strongestNear(m1Up, i) : -99;
    return most > 0 ? most : Infinity;
  };
  for (let d = 0; d < DIRECTIONS; d++) {
    for (let k = 0; k < KMS; k++) {
      const i = (d >> 1) * KMS + k;
      const sure = melts(high[i]! - zero[i]!, cc4?.[i] || 0.98, topx4[i]!, aboveIt(i));
      if (!sure) continue;
      for (let q = 0; q < PER_KM; q++) {
        const at = d * QUARTERS + k * PER_KM + q;
        if (dbz[at]! > 25) dbz[at]! -= sure * tooStrong(dbz[at]!);
      }
    }
  }
  return dbz;
}
