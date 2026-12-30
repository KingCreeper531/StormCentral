/**
 * Singapore's weather radar, as the National Environment Agency (NEA) hands it out on data.gov.sg ("Weather Radar Images", a
 * beta since August 2026): every 5 minutes, one to two minutes after its time, as small pictures of 480 by 480 pixels, one of
 * 240 km around Singapore (1 km a pixel) and one of 480 km (2 km). No key; without one it takes 6 questions in 10 seconds.
 *
 * Terms: the Singapore Open Data Licence, version 1.0 (data.gov.sg/open-data-licence, read December 30, 2026). Anybody may
 * "use, access, download, copy, distribute, transmit, modify and adapt the datasets, or any derived analyses or applications,
 * whether commercially or non-commercially", with "a conspicuous notice acknowledging the source of the datasets and including
 * a link to the most recent version of this Licence" (credits.ts), and not "in a way that suggests any official status".
 *
 * What the pictures don't say was counted on 283 of them (December 24, 28 and 29, 2026):
 *  - They lie where they say: 92 rain gauges fit best without any shift (correlation 0.8). But the radar isn't in the middle,
 *    at Changi: all the rays in them meet at Seletar.
 *  - See-through is "no rain" and "not looked" alike. From SEES_KM on echoes get rare. In BLIND, behind something high, there
 *    is half as often rain as beside it, from some 20 km out: what's empty there counts as unseen.
 *  - A color is a step of 1 dB in the rain rate, the ninth 1 mm/h: from the same gauges, right to some 3 dBZ up to 40 mm/h.
 *    They give them only words. "Moderate" begins at 36 dBZ then and "Heavy" at 50; on our scale it's 35 and 50. The note on
 *    the map calls the strength our estimate.
 *  - The last ten columns of the 240 km picture are broken; the 480 km one has them right.
 */

/** Where the radar stands: Seletar. */
export const SG_RADAR = { lat: 1.42, lon: 103.867 };
export const SEES_KM = 240;
/** Directions from the radar, in degrees, and from how far out nobody can tell whether it rains there. */
export const BLIND: readonly (readonly [from: number, to: number])[] = [[77, 87], [184, 208]];
export const BLIND_FROM_KM = 20;

/** The pictures' edges, [w, n, e, s], as the service says them. */
export const SG_NEAR = [101.810507, 3.506012, 106.130495, -0.809711] as const;
export const SG_WIDE = [99.638609, 5.657912, 108.290871, -2.967382] as const;
export const SG_PIXELS = 480;

/** Ours: the wide one's area, in pixels of some 1 km. */
export const SG_SIZE = 960;

/** Column and row of a place. */
export function toSingapore(lat: number, lon: number, out: Float64Array | number[] = [0, 0]): typeof out {
  const [w, n, e, s] = SG_WIDE;
  out[0] = ((lon - w) / (e - w)) * SG_SIZE;
  out[1] = ((n - lat) / (n - s)) * SG_SIZE;
  return out;
}
