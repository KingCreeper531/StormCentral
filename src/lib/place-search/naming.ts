import { bearingDeg, haversineKm, type LatLon } from "../geo";
import { cornerOf, SQUARE, SQUARE_STEPS, squareOf, type NameSquare, type Outline, type Town } from "./squares";

/**
 * What a person living there calls a position: "Norman, OK", between towns "3 mi N of Norman, OK", on a lake "Lake
 * Thunderbird, OK". Runs in the browser, which gets the outlines of the half-degree square around it (squares.ts) and
 * tells nobody where in it the person is.
 */
export interface NamingWords {
  /** Miles or kilometres. */
  metric?: boolean;
  /** In Spanish the direction has other words ("5 km al NO de Norman, OK"). */
  spanish?: boolean;
}

const KM_PER_STEP = (SQUARE * 111.2) / SQUARE_STEPS;
/** The outlines are off by up to 100 m, and so is a phone: so near a town's edge you're in town. */
const AT_THE_EDGE_KM = 0.25;
/** On the water, not in a house on its shore. */
const OFF_SHORE_KM = 0.12;
/** Farther than this from any town, the sea has a better name than the town. */
const HIGH_SEA_KM = 400;
const MI = 1.609344;

/** Whether the point lies in the outline, and how far it is from the nearest line that isn't the square's own edge. */
function inside(rings: number[][], px: number, py: number, squash: number): { in: boolean; km: number } {
  let odd = false;
  let nearest = Infinity;
  for (const r of rings) {
    const n = r.length / 2;
    let x = 0;
    let y = 0;
    const xs = new Array<number>(n);
    const ys = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      xs[i] = x += r[2 * i]!;
      ys[i] = y += r[2 * i + 1]!;
    }
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const [ax, ay, bx, by] = [xs[j]!, ys[j]!, xs[i]!, ys[i]!];
      if (by > py !== ay > py && px < ((ax - bx) * (py - by)) / (ay - by) + bx) odd = !odd;
      if ((ax === bx && (ax === 0 || ax === SQUARE_STEPS)) || (ay === by && (ay === 0 || ay === SQUARE_STEPS))) continue;
      const dx = (bx - ax) * squash;
      const dy = by - ay;
      const qx = (px - ax) * squash;
      const qy = py - ay;
      const t = Math.max(0, Math.min(1, (qx * dx + qy * dy) / (dx * dx + dy * dy || 1)));
      nearest = Math.min(nearest, Math.hypot(qx - t * dx, qy - t * dy));
    }
  }
  return { in: odd, km: nearest * KM_PER_STEP };
}

const SIDES = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
const label = (name: string, of: string) => (of && of !== name ? `${name}, ${of}` : name);

function besideTown(p: LatLon, town: Town, { metric, spanish }: NamingWords): string {
  const to = { lat: town[2], lon: town[3] };
  const km = haversineKm(p, to);
  const far = Math.round(metric ? km : km / MI);
  const name = label(town[0], town[1]);
  if (far < 1) return name;
  const side = SIDES[Math.round(bearingDeg(to, p) / 45) % 8]!;
  return spanish ? `${far} ${metric ? "km" : "mi"} al ${side.replace("W", "O")} de ${name}` : `${far} ${metric ? "km" : "mi"} ${side} of ${name}`;
}

/** The town people measure from: the nearest, but a hamlet has to be a good deal nearer than a town. */
const reach = (km: number, weight: number) => km * (weight < 60 ? 1.9 : weight < 80 ? 1.5 : weight < 100 ? 1.2 : 1);
/** About how far a town's streets go from its middle, abroad, where there are no outlines: 100,000 people 5 km, 8 million 25. */
const townKm = (weight: number) => 0.9 + 0.0235 * 10 ** (weight / 78);

function best(towns: Town[], score: (t: Town) => number): Town | null {
  let found: Town | null = null;
  let least = Infinity;
  for (const t of towns) {
    const s = score(t);
    if (s < least) (least = s), (found = t);
  }
  return found;
}

function ocean({ lat, lon }: LatLon): string {
  if (lat > 66) return "Arctic Ocean";
  if (lat < -60) return "Southern Ocean";
  // From the Bering Strait down the Americas, and from Africa's Cape to Asia and Australia.
  if (lon < -100 || lon > 145 || (lon < -70 && lat < 8) || (lon > 105 && lat > -8)) return "Pacific Ocean";
  return lon > 20 && lat < 30 ? "Indian Ocean" : "Atlantic Ocean";
}

/** The name, or null where there is none. `square` has to be the one `p` is in. */
export function nameOf(p: LatLon, square: NameSquare, words: NamingWords = {}): string | null {
  const corner = cornerOf(squareOf(p.lat, p.lon));
  const x = ((((p.lon - corner.lon) % 360) + 360) % 360) * (SQUARE_STEPS / SQUARE);
  const y = (p.lat - corner.lat) * (SQUARE_STEPS / SQUARE);
  const squash = Math.cos((p.lat * Math.PI) / 180);
  const at = (o: Outline) => inside(o[2], x, y, squash);

  const county = square.counties.find((o) => at(o).in);
  for (const o of square.waters) {
    const w = at(o);
    if (w.in && w.km > OFF_SHORE_KM) return label(o[0], county?.[1] ?? "");
  }
  let edge: Outline | null = null;
  let edgeKm = AT_THE_EDGE_KM;
  for (const o of square.towns) {
    const w = at(o);
    if (w.in) return label(o[0], o[1]);
    if (w.km < edgeKm) (edgeKm = w.km), (edge = o);
  }
  if (edge) return label(edge[0], edge[1]);

  const km = (t: Town) => haversineKm(p, { lat: t[2], lon: t[3] });
  if (!county) {
    // Not on American ground: in the town abroad whose streets reach this far, the smaller one where two do.
    const here = best(square.near.filter((t) => !t[5] && km(t) < townKm(t[4])), (t) => km(t) / townKm(t[4]) ** 0.7);
    if (here) return label(here[0], here[1]);
  }
  const town = best(square.near, (t) => reach(km(t), t[4]));
  if (!town || km(town) > HIGH_SEA_KM) return county ? label(county[0], county[1]) : town || !square.near.length ? ocean(p) : null;
  return besideTown(p, town, words);
}
