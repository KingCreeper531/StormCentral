/**
 * Europe's shared radar picture: EUMETNET OPERA's CIRRUS composite, the highest reflectivity over each square kilometer,
 * every 5 minutes, from about 160 radars of 25 countries. This is its shape: where on Earth its pixels lie, and what a
 * byte of ours stands for. The server reads the files (server/europe-radar.ts).
 *
 * Terms (docs/1-ORD-API-overview.md in github.com/EUMETNET/openradardata-documentation, read December 28, 2026): "The
 * property rights of OPERA composite products are held by EUMETNET, which has decided to distribute these products under
 * the CC BY 4.0 license"; every file says the same in how/license. CC BY 4.0 asks for the owner's name, a link to the
 * license, and a word that the material was changed. We change it: specks and faint echoes go (clean.ts), and it's put on
 * our map's projection and in NOAA's colors. No key; the file store has no written limit (the API has one: 60 questions
 * an hour without a key, and "not recommended for permanent usage", so that's not what we ask). Nobody looks after it
 * around the clock before 2027.
 */

/** Pixels, 1 km each, from the northwest corner. */
export const EU_WIDTH = 3800;
export const EU_HEIGHT = 4400;

/** No radar looked. */
export const UNSEEN = 0;
/** A radar looked, and there's no echo. */
export const CLEAR = 1;
/** The same, but every radar that looked is far away (FAR_KM in clean.ts): there can be rain or snow it passed over. No echo that stays is as faint as this level would be. */
export const FAR_CLEAR = 2;
/** Any other level: half a dBZ a step, as on our own map (joined.ts). */
export const levelOf = (dbz: number) => Math.max(2, Math.min(255, Math.round((dbz + 33) * 2)));
export const dbzOfLevel = (level: number) => level / 2 - 33;

/** The file's own projection: +proj=laea +lat_0=55 +lon_0=10 +x_0=1950000 +y_0=-2100000 +ellps=WGS84. A file with another one isn't read. */
export const EU_PROJ = "+proj=laea +lat_0=55.0 +lon_0=10.0 +x_0=1950000.0 +y_0=-2100000.0 +units=m +ellps=WGS84";
const RAD = Math.PI / 180;
const A = 6378137;
const E2 = 0.0066943799901413165;
const E = Math.sqrt(E2);
/** q of the authalic latitude (Snyder 3-12). */
const qOf = (sin: number) => (1 - E2) * (sin / (1 - E2 * sin * sin) - Math.log((1 - E * sin) / (1 + E * sin)) / (2 * E));
const QP = qOf(1);
const RQ = A * Math.sqrt(QP / 2);
const [S0, C0] = [Math.sin(55 * RAD), Math.cos(55 * RAD)];
const SB1 = qOf(S0) / QP;
const CB1 = Math.sqrt(1 - SB1 * SB1);
const D = (A * (C0 / Math.sqrt(1 - E2 * S0 * S0))) / (RQ * CB1);

/** Where a place lies in the picture: columns from its west edge and rows from its north edge, in km. Written to `out`. */
export function toPicture(lat: number, lon: number, out: Float64Array | number[] = [0, 0]): typeof out {
  const sb = qOf(Math.sin(lat * RAD)) / QP;
  const cb = Math.sqrt(Math.max(0, 1 - sb * sb));
  const dl = (lon - 10) * RAD;
  const cos = Math.cos(dl);
  const b = RQ * Math.sqrt(2 / (1 + SB1 * sb + CB1 * cb * cos));
  out[0] = (b * D * cb * Math.sin(dl) + 1950000) / 1000;
  out[1] = -((b / D) * (CB1 * sb - SB1 * cb * cos) - 2100000) / 1000;
  return out;
}
