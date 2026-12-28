import type { Feature, FeatureCollection, Point } from "geojson";
import type { WeatherAlert } from "../api/types";
import { countiesOf } from "../broadcast/places";
import { haversineKm, type LatLon } from "../geo";
import { nameKey } from "../place-search/text";
import { US_STATES } from "../us-states";

/** The names of US counties, each with the point it's written at (scripts/make-county-names.py): 30 KB, loaded once a map is near enough to show them. */
export const COUNTY_NAMES_URL = "/names/1/counties.json";
/** From here on their names show, those of wide counties first. */
export const COUNTIES_FROM = 7.4;
/** Here streets have taken over. */
export const COUNTIES_TO = 11.6;

/** The file, in columns. `id`: the Census's number, state and county ("40005"), each as what it adds to the one before. `wide`: hundredths of a degree at that point. */
export interface CountyFile {
  kinds: string[];
  id: number[];
  name: string[];
  kind: number[];
  lon: number[];
  lat: number[];
  wide: number[];
}

/** The Census's numbers of the states. */
const STATES = "01AL02AK04AZ05AR06CA08CO09CT10DE11DC12FL13GA15HI16ID17IL18IN19IA20KS21KY22LA23ME24MD25MA26MI27MN28MS29MO30MT31NE32NV33NH34NJ35NM36NY37NC38ND39OH40OK41OR42PA44RI45SC46SD47TN48TX49UT50VT51VA53WA54WV55WI56WY60AS66GU69MP72PR78VI";
const numberOf = new Map([...STATES.matchAll(/(\d\d)([A-Z]{2})/g)].map((m) => [m[2]!, Number(m[1])]));

/** The pixels a capital with its spacing takes at the smallest size. */
const LETTER = 8.4;
/** The zoom, a whole one, from which a name fits its county: MapLibre reads a zoom in a filter in whole steps. */
export function fitsFrom(label: string, wide: number): number {
  const longest = Math.max(...label.split(" ").map((w) => w.length));
  return Math.min(10, Math.max(7, Math.round(Math.log2((longest * LETTER * 360) / (512 * (wide / 100))))));
}

/** "Pontotoc", but "Rapides Parish", "Nome Census Area" and "Ponce Municipio", as people there and the warnings say. */
export function countyFeatures(f: CountyFile): FeatureCollection<Point> {
  let id = 0;
  const features = f.name.map((name, i): Feature<Point> => {
    id += f.id[i]!;
    const kind = f.kinds[f.kind[i]!];
    const label = kind ? `${name} ${kind}` : name;
    return { type: "Feature", geometry: { type: "Point", coordinates: [f.lon[i]!, f.lat[i]!] }, properties: { id, name, label, from: fitsFrom(label, f.wide[i]!), wide: f.wide[i]! } };
  });
  return { type: "FeatureCollection", features };
}

/** The counties in a bulletin's own codes: "OKC005-029-LAC103>105-192230-". */
function codesIn(text: string): Set<number> {
  const out = new Set<number>();
  for (const [block] of text.matchAll(/^[A-Z]{2}[CZ]\d{3}[->][\dA-Z>\-\s]*?\d{6}-\s*$/gm)) {
    let state: number | undefined;
    for (const m of block.matchAll(/([A-Z]{2}[CZ])?(\d{3})(?:>(\d{3}))?(?=[->])/g)) {
      // The time at the end has six digits, and zones ("OKZ") aren't counties.
      if (m[1]) state = m[1][2] === "C" ? numberOf.get(m[1].slice(0, 2)) : undefined;
      if (state == null || /\d/.test(block[m.index - 1] ?? "")) continue;
      for (let n = Number(m[2]); n <= Number(m[3] ?? m[2]); n++) out.add(state * 1000 + n);
    }
  }
  return out;
}

/** Of an official warning's list of counties ("Ashe, NC; Watauga, NC") the one whose middle is nearest, as the list has it; null where it names other areas. */
export function nearestIn(areaDesc: string, counties: FeatureCollection<Point>, near: LatLon): string | null {
  const listed = new Map(areaDesc.split(";").flatMap((z) => {
    const m = /^\s*(.+), ([A-Z]{2})\s*$/.exec(z);
    return m && numberOf.has(m[2]!) ? [[`${numberOf.get(m[2]!)} ${plain(m[1]!)}`, z.trim()] as const] : [];
  }));
  let best: { zone: string; km: number } | null = null;
  for (const { properties: p, geometry: g } of listed.size ? counties.features : []) {
    const zone = listed.get(`${Math.floor(p!.id / 1000)} ${plain(p!.name)}`);
    const km = zone ? haversineKm(near, { lon: g.coordinates[0]!, lat: g.coordinates[1]! }) : Infinity;
    if (zone && (!best || km < best.km)) best = { zone, km };
  }
  return best?.zone ?? null;
}

/** The Census writes "LaSalle", the weather service "La Salle". */
const plain = (name: string) => nameKey(name).replaceAll(" ", "");

/** The Census's numbers of the counties an official warning is for: by its codes, or by its list of areas ("Atoka, OK; Coal, OK"). */
export function warnedCounties(a: Pick<WeatherAlert, "areaDesc">, text: string, counties: FeatureCollection<Point>): number[] {
  const codes = codesIn(text);
  if (codes.size) return [...codes];
  const listed = new Set(countiesOf(a.areaDesc).map((c) => `${c.state} ${plain(c.name)}`));
  if (!listed.size) return [];
  const states = new Map([...numberOf].map(([code, n]) => [n, US_STATES[code]]));
  return counties.features.filter(({ properties: p }) => listed.has(`${states.get(Math.floor(p!.id / 1000))} ${plain(p!.name)}`)).map((f) => f.properties!.id);
}
