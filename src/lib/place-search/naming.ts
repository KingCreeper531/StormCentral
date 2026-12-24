import { bearingDeg, haversineKm, type LatLon } from "../geo";
import { cornerOf, MARGIN_STEPS, SQUARE, SQUARE_STEPS, squareOf, type NameSquare, type Outline, type Town } from "./squares";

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

/** Where outlines are cut off. */
const FIRST = -MARGIN_STEPS;
const LAST = SQUARE_STEPS + MARGIN_STEPS;
const KM_PER_STEP = (SQUARE * 111.2) / SQUARE_STEPS;
/** The outlines are off by up to 100 m, and so is a phone: so near a town's edge you're in town. */
const AT_THE_EDGE_KM = 0.25;
/** Off American ground, so near that it is only the outline that is off: a river's other bank is farther. */
const ACROSS_KM = 0.06;
/** Off American ground and this near to a town abroad is abroad: St. Stephen's outskirts, not "1 mi N of Calais, ME". */
const ABROAD_KM = 6;
/** On the water, not in a house on its shore. */
const OFF_SHORE_KM = 0.12;
/** Farther than this from any town, the sea has a better name than the town. */
const HIGH_SEA_KM = 400;
const MI = 1.609344;

/** Whether the point lies in the outline, and how far it is from the nearest line that isn't where the outline is cut off. */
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
      if ((ax === bx && (ax === FIRST || ax === LAST)) || (ay === by && (ay === FIRST || ay === LAST))) continue;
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
/** Within a kilometre of a city of 50,000 people is in it, on its bridges and piers too. */
const CITY = 140;
const CITY_EDGE_KM = 1;
/** About how far a town's streets go from its middle, abroad, where there are no outlines: 100,000 people 5 km, 8 million 25. */
const townKm = (weight: number) => 0.9 + 0.06 * 10 ** (weight / 81.5);

function best(towns: Town[], score: (t: Town) => number): Town | null {
  let found: Town | null = null;
  let least = Infinity;
  for (const t of towns) {
    const s = score(t);
    if (s < least) {
      least = s;
      found = t;
    }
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

/** How far (km) from American land a point is, as far as the outlines say: they are off by up to 150 m and leave small islands out. */
export function offShoreKm(p: LatLon, square: NameSquare): number {
  const { at } = within(p, squareOf(p.lat, p.lon));
  const fromLand = Math.min(...square.counties.map((o) => (at(o).in ? 0 : at(o).km)));
  return Math.max(fromLand, ...square.waters.map((o) => (at(o).in ? at(o).km : 0)));
}

/** Looks from a point at outlines of square number `id`. */
function within(p: LatLon, id: number) {
  const corner = cornerOf(id);
  const x = ((((p.lon - corner.lon + 180) % 360) + 360) % 360 - 180) * (SQUARE_STEPS / SQUARE);
  const y = (p.lat - corner.lat) * (SQUARE_STEPS / SQUARE);
  const squash = Math.cos((p.lat * Math.PI) / 180);
  return { at: (o: Outline) => inside(o[2], x, y, squash) };
}

/** The name, or null where there is none. `square` is number `id`, by default the one `p` is in. */
export function nameOf(p: LatLon, square: NameSquare, words: NamingWords = {}, id = squareOf(p.lat, p.lon)): string | null {
  const { at } = within(p, id);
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
    // Only on American ground: a kilometre from Laredo's edge is Nuevo Laredo.
    const city = county && w.km < CITY_EDGE_KM && square.near.some((t) => t[4] >= CITY && t[0] === o[0] && t[1] === o[1]);
    const from = city ? (w.km / CITY_EDGE_KM) * AT_THE_EDGE_KM : w.km;
    if (from < edgeKm) {
      edgeKm = from;
      edge = o;
    }
  }
  if (edge && (county || edgeKm < ACROSS_KM)) return label(edge[0], edge[1]);

  const km = (t: Town) => haversineKm(p, { lat: t[2], lon: t[3] });
  if (!county) {
    // Not on American ground: in the town abroad whose streets reach this far. Where several do, the one it is deepest in,
    // but a quarter or village well inside a city thirty times its size is that city.
    const around = square.near.filter((t) => !t[5] && km(t) < townKm(t[4]));
    const deep = (t: Town) => km(t) / townKm(t[4]);
    const city = Math.max(0, ...around.filter((t) => deep(t) < 0.8).map((t) => t[4]));
    const here = best(around.filter((t) => t[4] > city - 45), deep);
    if (here) return label(here[0], here[1]);
    if (edge) return label(edge[0], edge[1]);
  }
  // In New Mexico, a town in New Mexico: across a state line it has to be a good deal nearer, across the border much more.
  const beside = !county && square.near.some((t) => !t[5] && km(t) < ABROAD_KM);
  const foreign = (t: Town) => (!county ? (beside && t[5] ? 3 : 1) : t[1] === county[1] ? 1 : t[5] ? 1.4 : 3);
  const town = best(square.near, (t) => reach(km(t), t[4]) * foreign(t));
  if (!town || km(town) > HIGH_SEA_KM) return county ? label(county[0], county[1]) : town || !square.near.length ? ocean(p) : null;
  return besideTown(p, town, words);
}
