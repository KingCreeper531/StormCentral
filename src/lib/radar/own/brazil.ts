/**
 * Brazil's weather radars, as INPE hands them out: for each radar a picture of the echoes 3 km up, a pixel per kilometer,
 * every 5 to 15 minutes, some 16 minutes after its time (counted on December 28, 2026; Maceió's takes 26). Twelve radars
 * come as numbers. The Amazon's (SIPAM) come only as small pictures, 20 to 70 minutes late, and are left out.
 *
 * Terms: the collection "br-weather-radar-cappi-1" in INPE's own catalogue (data.inpe.br/bdc/stac/v1, read December 28,
 * 2026) names its license as "Creative Commons Attribution 4.0 International", and as owners INPE and the services whose
 * radars they are. So: their name, a link to the license, and that we changed it. No key, no written limit.
 *
 * A picture is put together from scans up to a quarter of an hour older than its time. Behind hills some radars have dark
 * rays (Canguçu has three): the files don't mark them, so they look dry, and the note on the map says that hills can hide rain.
 * At 3 km up rain from low clouds is missed, also close to a radar. As these pictures are always 20 minutes old and more, a
 * place is never called dry by them (OLD_MIN in nowcast-view.ts).
 */

/** A hundredth of a degree a pixel, from the northwest corner. */
export const BR_WEST = -58;
export const BR_NORTH = -4;
export const BR_WIDTH = 2600;
export const BR_HEIGHT = 3200;
export const BR_PER_DEGREE = 100;

/** Column and row of a place. */
export function toBrazil(lat: number, lon: number, out: Float64Array | number[] = [0, 0]): typeof out {
  out[0] = (lon - BR_WEST) * BR_PER_DEGREE;
  out[1] = (BR_NORTH - lat) * BR_PER_DEGREE;
  return out;
}

/**
 * Where the radars stand, and how far they see at that height, in km: the files don't tell "nothing there" from "not
 * looked". Counted as how far out there was ever an echo in 57 scans of six moments, less a few: Cemaden's and Macaé's end at
 * 160 to 170 km (Petrolina's at 130), Chapecó's at 200, the air force's (DECEA) at 230 to 250. Their names are on the server
 * (server/own-radar/brazil.ts): the page needs none.
 */
// prettier-ignore
export const BRAZIL_RADARS = [
  { lat: -9.53, lon: -35.77, km: 160 }, { lat: -9.35, lon: -40.57, km: 130 }, { lat: -12.88, lon: -38.32, km: 160 }, { lat: -15.98, lon: -44.68, km: 160 }, { lat: -31.37, lon: -52.71, km: 240 }, { lat: -15.95, lon: -48.03, km: 240 }, { lat: -28.1, lon: -49.48, km: 240 }, { lat: -22.44, lon: -43.31, km: 240 }, { lat: -23.57, lon: -47.1, km: 240 }, { lat: -22.39, lon: -41.88, km: 160 }, { lat: -27.02, lon: -52.61, km: 190 }, { lat: -19.96, lon: -40.56, km: 160 },
] as const;
