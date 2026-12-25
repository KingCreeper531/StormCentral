/**
 * Makes our own place search's list (src/lib/place-search/data/search.br) from the lists in sources.ts:
 *
 *   node scripts/place-search/run.mjs build <folder for the downloads>   kept there for the next time
 *   node scripts/place-search/run.mjs build-names <the same folder>       the towns and lakes behind "Norman, OK"
 *
 * The downloads are about 2 GB, most of it water. To renew both, set the years in sources.ts, empty the folder, run both and commit what they write.
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { brotliCompressSync, constants } from "node:zlib";
import { cellOf, CELLS, KIND, pack, WORD, type Kind, type Region } from "../../src/lib/place-search/format";
import { FLIGHTS } from "../../src/lib/place-search/flights";
import { fold, nameKey } from "../../src/lib/place-search/text";
import { RENAMED } from "./airport-names";
import { censusName } from "./census-names";
import { readLand, readTowns } from "./land";
import { getSources, madeOn, table, unzip, zipLines } from "./sources";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node scripts/place-search/run.mjs build <folder for the downloads>");
const from = getSources(path.resolve(dir));
const OUT = path.join(import.meta.dirname, "../../src/lib/place-search/data/search.br");

interface Entry {
  name: string;
  lat: number;
  lon: number;
  weight: number;
  kind: Kind;
  region: number;
  county: number;
  /** Folded other names. */
  also: Set<string>;
  people?: number;
  /** Its point is where the town is, not only the middle of its area. */
  centred?: boolean;
  /** The number of its outline at the Census. */
  geoid?: string;
  /** The county its area's middle is in, as land.ts writes it: a town drawn wholly in one county stays there. */
  middle?: { lat: number; lon: number };
  /** How far (km) the town can be from the middle of its area. */
  within?: number;
  /** What a few cities are called; counts like the name. */
  nick?: Set<string>;
  /** A landmark's or airport's name without the words that only say what it is. */
  core?: Set<string>;
  /** A beach or a seashore: people save it, and lie on it, so its point has to be ashore too. */
  beach?: boolean;
}
/** A round area of this many square metres, half as wide again and 5 km: Sitka's land goes on for 60 km. */
const reachOf = (area: number) => Math.max(12, 5 + 1.5 * Math.sqrt(area / 1e6 / Math.PI));
const places: Entry[] = [];

/* ---------- Places near a point ---------- */

const SQ = 10; // a tenth of a degree
class Near<T extends { lat: number; lon: number }> {
  private squares = new Map<number, T[]>();
  add(e: T) {
    const k = Math.floor((e.lat + 90) * SQ) * 3600 + Math.floor((e.lon + 180) * SQ);
    const list = this.squares.get(k);
    if (list) list.push(e);
    else this.squares.set(k, [e]);
  }
  /** The nearest that will do, within `km`. */
  find(lat: number, lon: number, km: number, ok: (e: T) => boolean): T | null {
    const squash = Math.cos((lat * Math.PI) / 180);
    const dy = Math.ceil((km / 111.2) * SQ);
    const dx = Math.min(1800, Math.ceil((km / 111.2 / Math.max(0.05, squash)) * SQ));
    const y = Math.floor((lat + 90) * SQ);
    const x = Math.floor((lon + 180) * SQ);
    let best: T | null = null;
    let nearest = km;
    for (let i = y - dy; i <= y + dy; i++)
      for (let j = x - dx; j <= x + dx; j++)
        for (const e of this.squares.get(i * 3600 + j) ?? []) {
          const d = 111.2 * Math.hypot(e.lat - lat, (e.lon - lon) * squash);
          if (d <= nearest && ok(e)) {
            best = e;
            nearest = d;
          }
        }
    return best;
  }
}

/* ---------- Countries, states and provinces ---------- */

const countries: Record<string, { name: string; words: string[] }> = {};
const countryPeople = new Map<string, number>();
/** What people in each country speak, of what GeoNames has names in. */
const speaks = new Map<string, Set<string>>();
for (const line of readFileSync(from.countries, "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const c = line.split("\t");
  countries[c[0]!] = { name: c[4]!, words: [fold(c[4]!), fold(c[1]!)] };
  countryPeople.set(c[0]!, Number(c[7]));
  speaks.set(c[0]!, new Set(c[15]!.split(",").slice(0, 4).map((l) => l.split("-")[0]!)));
}
for (const [cc, words] of Object.entries({ US: ["usa", "us", "united states of america", "america", "estados unidos", "eeuu", "ee uu"], GB: ["uk", "great britain", "england", "scotland", "wales", "northern ireland", "reino unido", "inglaterra", "escocia"], AE: ["uae"], CZ: ["czech republic"], NL: ["netherlands", "holland"], BS: ["bahamas", "the bahamas"], KR: ["korea"], BA: ["bosnia"] }))
  countries[cc]!.words.push(...words);

const CANADA: Record<string, string> = { "01": "AB", "02": "BC", "03": "MB", "04": "NB", "05": "NL", "07": "NS", "08": "ON", "09": "PE", "10": "QC", "11": "SK", "12": "YT", "13": "NT", "14": "NU" };
/** Census and GNIS write the islands' states like countries; so does GeoNames. */
const TERRITORIES = { PR: "Puerto Rico", VI: "U.S. Virgin Islands", GU: "Guam", MP: "Northern Mariana Islands", AS: "American Samoa" } as const;

const regions: Region[] = [{ name: "", cc: "", short: "", words: [] }];
const regionOf = new Map<string, number>();
function addRegion(key: string, r: Region) {
  regionOf.set(key, regions.length);
  regions.push(r);
}
for (const line of readFileSync(from.admin1, "utf8").split("\n")) {
  const [code, name] = line.split("\t");
  if (!code || !name) continue;
  const [cc, a1] = code.split(".") as [string, string];
  const short = cc === "US" ? a1 : cc === "CA" ? (CANADA[a1] ?? "") : "";
  addRegion(code, { name, cc, short, words: [...new Set([fold(name), ...(short ? [short.toLowerCase()] : [])])] });
}
for (const [cc, name] of Object.entries(TERRITORIES)) addRegion(`US.${cc}`, { name, cc: "US", short: cc, words: [fold(name), cc.toLowerCase()] });
regions[regionOf.get("US.DC")!]!.words.push("d c");
/** A country alone, for places without a state. */
const countryRegion = (cc: string) => {
  const key = `${cc}.`;
  if (!regionOf.has(key)) addRegion(key, { name: "", cc, short: "", words: [] });
  return regionOf.get(key)!;
};

const counties = [""];
const countyOf = new Map<string, number>();
const countyIndex = (state: string, name: string) => {
  const key = `${state}|${name}`;
  if (!countyOf.has(key)) countyOf.set(key, counties.push(name) - 1);
  return countyOf.get(key)!;
};

/* ---------- How much a place weighs ---------- */

const byPeople = (n: number) => Math.min(250, Math.round(30 * Math.log10(Math.max(n, 1))));
/** A hamlet nobody counted: like 15 people. */
const UNCOUNTED = 35;
const names = (list: string) => (list ? list.split(",") : []);
/** Lakes, parks and the like, by how many languages and lists write about them. */
const byFame = (others: number) => Math.round(45 + 16 * Math.log2(1 + others));

/* ---------- The United States: Census places ---------- */

const people = new Map<string, number>();
const countyPeople = new Map<string, number>();
const townshipPeople = new Map<string, number>();
for (const line of readFileSync(from.population, "latin1").split(/\r?\n/)) {
  const c = line.split(",");
  if (c[0] === "162") people.set(c[1]! + c[3]!, Number(c.at(-1)));
  else if (c[0] === "061") townshipPeople.set(c[1]! + c[2]! + c[4]!, Number(c.at(-1)));
  else if (c[0] === "050") countyPeople.set(c[1]! + c[2]!, Number(c.at(-1)));
}

const near = new Near<Entry>();
const gnisCounty = new Map<string, string>();
interface Hamlet { id: string; name: string; state: string; county: string; lat: number; lon: number }
const hamlets: Hamlet[] = [];
const STATE_SHORT = new Map(regions.filter((r) => r.cc === "US").map((r) => [r.name, r.short]));
STATE_SHORT.set("United States Virgin Islands", "VI").set("Commonwealth of the Northern Mariana Islands", "MP");
{
  let head: string[] = [];
  for await (const lines of zipLines(from.gnis, "domesticnames_national.txt")) for (const line of lines) {
    const c = line.replace(/^\uFEFF/, "").trimEnd().split("|");
    if (!head.length) {
      head = c;
      continue;
    }
    const cell = (n: string) => c[head.indexOf(n)] ?? "";
    const kind = cell("feature_class");
    if (kind !== "Civil" && kind !== "Census" && kind !== "Populated Place") continue;
    const state = STATE_SHORT.get(cell("state_name")) ?? "";
    gnisCounty.set(String(Number(cell("feature_id"))), cell("county_name"));
    const lat = Number(cell("prim_lat_dec"));
    const lon = Number(cell("prim_long_dec"));
    if (kind === "Populated Place" && state && lat && lon && !/\(historical\)/i.test(cell("feature_name"))) hamlets.push({ id: cell("feature_id"), name: cell("feature_name"), state, county: cell("county_name"), lat, lon });
  }
}

const countyLabel = new Map<string, string>(); // "OK|Cleveland" → "Cleveland County"
const countyByNumber = new Map<string, string>();
for (const c of table(unzip(from.counties, ".txt").toString("utf8"), "|")) {
  const label = c.NAME!;
  const bare = label.replace(/ (County|Parish|Municipio|Borough|Census Area|City and Borough|Municipality|Planning Region|city)$/, "");
  countyLabel.set(`${c.USPS}|${bare}`, label);
  countyByNumber.set(c.GEOID!, label);
  const n = countyPeople.get(c.GEOID!) ?? 0;
  // Virginia's independent cities are towns already.
  if (/ city$/.test(label) || label === "District of Columbia") continue;
  places.push({ name: label, lat: Number(c.INTPTLAT), lon: Number(c.INTPTLONG), weight: n ? byPeople(n) - 10 : 100, kind: KIND.county, region: regionOf.get(`US.${c.USPS}`)!, county: 0, also: new Set() });
}
const countyFor = (state: string, name: string) => (name ? countyIndex(state, countyLabel.get(`${state}|${name}`) ?? name) : 0);

for (const p of table(unzip(from.places, ".txt").toString("utf8"), "|")) {
  const { name, also } = censusName(p.NAME!);
  const n = people.get(p.GEOID!) ?? 0;
  const e: Entry = {
    name, lat: Number(p.INTPTLAT), lon: Number(p.INTPTLONG), weight: n ? byPeople(n) : UNCOUNTED + 5, people: n, kind: KIND.place, region: regionOf.get(`US.${p.USPS}`)!,
    county: countyFor(p.USPS!, gnisCounty.get(String(Number(p.ANSICODE))) ?? ""), also: new Set(also.map(nameKey)),
    within: reachOf(Number(p.ALAND) + Number(p.AWATER)), geoid: p.GEOID!, middle: { lat: Number(p.INTPTLAT), lon: Number(p.INTPTLONG) },
  };
  places.push(e);
  near.add(e);
}
const censusPlaces = places.filter((p) => p.kind === KIND.place).length;
if (censusPlaces < 31_000) throw new Error(`Only ${censusPlaces} Census places`);

/** nameKey, remembered: the same names are compared over and over. */
const keys = new Map<string, string>();
function keyOf(name: string): string {
  let k = keys.get(name);
  if (k === undefined) keys.set(name, (k = nameKey(name)));
  return k;
}
const sameName = (a: string, e: Entry) => keyOf(e.name) === a || e.also.has(a);
/*
 * A town's middle is where its streets are, not the middle of its area, which can be far out in a bay: the USGS's point for
 * it, else GeoNames' (below). Each town takes the nearest of its name that its area can reach.
 */
const hamletsBy = new Map<string, Hamlet[]>();
for (const h of hamlets) {
  const k = `${regionOf.get(`US.${h.state}`)}|${nameKey(h.name)}`;
  const list = hamletsBy.get(k);
  if (list) list.push(h);
  else hamletsBy.set(k, [h]);
}
const flatKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => 111.2 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180));
/** The middles that were replaced, for when the better point is in the water. */
const other = new Map<Entry, { lat: number; lon: number }[]>();
function centre(e: Entry, at: { lat: number; lon: number }) {
  other.set(e, [...(other.get(e) ?? []), { lat: e.lat, lon: e.lon }]);
  Object.assign(e, { lat: at.lat, lon: at.lon, centred: true });
}
const taken = new Set<Hamlet>();
function centreByHamlet(e: Entry, state: string) {
  let best: Hamlet | null = null;
  let nearest = Infinity;
  // By its name first: "Lexington-Fayette" is the middle of the county, Lexington is downtown.
  for (const key of new Set([keyOf(e.name), ...e.also])) {
    if (best) break;
    for (const h of hamletsBy.get(`${e.region}|${key}`) ?? []) {
      const km = flatKm(e, h);
      // San Francisco's land has its middle out at sea, toward the Farallon Islands.
      // Parker in Arizona took in land 14 km away.
      const home = e.county > 0 && e.county === countyFor(state, h.county);
      const far = home ? ((e.people ?? 0) >= 20_000 ? 70 : 25) : 0;
      if (km < nearest && km <= Math.max(e.within ?? 12, far)) {
        nearest = km;
        best = h;
      }
    }
  }
  if (!best) return;
  taken.add(best);
  centre(e, best);
  if (!e.county) e.county = countyFor(state, best.county);
}
for (const e of places) if (e.kind === KIND.place) centreByHamlet(e, regions[e.region]!.short);
for (const h of hamlets) {
  const key = nameKey(h.name);
  const region = regionOf.get(`US.${h.state}`)!;
  if (taken.has(h) || near.find(h.lat, h.lon, 12, (e) => e.region === region && sameName(key, e))) continue;
  const e: Entry = { name: h.name, lat: h.lat, lon: h.lon, weight: UNCOUNTED, kind: KIND.part, region, county: countyFor(h.state, h.county), also: new Set() };
  places.push(e);
  near.add(e);
}

/*
 * Towns and townships that aren't cities to the Census: Whately in Massachusetts, Howell in New Jersey with its 54,000
 * people. A hamlet of the name there is the town; elsewhere they are listed by what people call them.
 */
const TOWNS = new Set("CT MA ME NH RI VT NY NJ".split(" "));
for (const t of table(unzip(from.towns, ".txt").toString("utf8"), "|")) {
  const n = townshipPeople.get(t.GEOID!) ?? 0;
  if (t.FUNCSTAT !== "A" || !/ (town|township)$/.test(t.NAME!) || n < (TOWNS.has(t.USPS!) ? 1 : 2_500)) continue;
  const bare = t.NAME!.replace(/ (?:charter )?(town|township)$/, "");
  const name = TOWNS.has(t.USPS!) ? bare : `${bare} Township`;
  const region = regionOf.get(`US.${t.USPS}`)!;
  const at = { lat: Number(t.INTPTLAT), lon: Number(t.INTPTLONG) };
  // Kittery in Maine reaches 15 km out to sea: its middle there isn't another town.
  const within = reachOf(Number(t.ALAND) + Number(t.AWATER));
  const known = near.find(at.lat, at.lon, within, (e) => e.region === region && (sameName(nameKey(bare), e) || sameName(nameKey(name), e)));
  const county = countyByNumber.has(t.GEOID!.slice(0, 5)) ? countyIndex(t.USPS!, countyByNumber.get(t.GEOID!.slice(0, 5))!) : 0;
  if (known) {
    // A place of its own with more people is another one, or its middle.
    if ((known.people ?? 0) < n && TOWNS.has(t.USPS!)) known.weight = Math.max(known.weight, byPeople(n));
    continue;
  }
  const e: Entry = { name, ...at, weight: byPeople(n), people: n, kind: KIND.part, region, county, also: new Set(name === bare ? [] : [nameKey(bare)]), within };
  places.push(e);
  near.add(e);
}

/** What people call a few cities that no list writes down. */
const NICKNAMES: Record<string, string> = {
  kc: "MO|Kansas City", vegas: "NV|Las Vegas", jax: "FL|Jacksonville", indy: "IN|Indianapolis", "st pete": "FL|St. Petersburg", "san fran": "CA|San Francisco", sf: "CA|San Francisco", slc: "UT|Salt Lake City",
  "st joe": "MO|St. Joseph", philly: "PA|Philadelphia", nola: "LA|New Orleans", okc: "OK|Oklahoma City",
};
for (const [short, full] of Object.entries(NICKNAMES)) {
  const [state, name] = full.split("|") as [string, string];
  const region = regionOf.get(`US.${state}`);
  const e = places.filter((p) => p.region === region && p.kind === KIND.place && p.name === name).sort((a, b) => b.weight - a.weight)[0];
  if (!e) throw new Error(`No ${name}, ${state}`);
  (e.nick ??= new Set()).add(nameKey(short));
}

/* ---------- GeoNames: the world, and what the US lists lack ---------- */

const WATER = new Set("LK LKS RSV LKI BAY GULF SEA OCN STRT SND LGN CHN FLLS".split(" "));
const LAND = new Set("PRK MT PK MTS ISL ISLS CAPE PEN VLC BCH DSRT CNYN AMUS MNMT HSTS RGN RESF FRST UNIV STDM ZOO PRMN CST RESN RESW MILB VAL AIRB".split(" "));
/** A piece of a big text keeps the whole text in memory; a copy doesn't. */
const copy = (s: string) => Buffer.from(s).toString();
/** The lines of it that are of use. */
const kept: string[][] = [];
const ids = new Set<string>();
for await (const lines of zipLines(from.geonames, "allcountries.txt"))
  for (const line of lines) {
    const f = line.split("\t");
    const code = f[7]!;
    if (!(f[6] === "P" || (f[6] === "A" && (code === "ADM1" || /^PCL/.test(code))) || (f[6] !== "A" && (code === "AIRP" || WATER.has(code) || LAND.has(code))))) continue;
    // A small landmark abroad, a village of nobody knows how many.
    if (f[8] !== "US" && ((f[6] === "P" && Number(f[14]) < 500 && !/^PPL[AC]/.test(code) && f[3]!.split(",").length < 20) || (f[6] !== "P" && f[6] !== "A" && f[3]!.length < 20))) continue;
    kept.push(copy(line).split("\t"));
    ids.add(kept.at(-1)![0]!);
  }

/** Other names by GeoNames number, in English, Spanish and every local language, with codes like "OKC", and what American towns were called before. */
const others = new Map<string, string>();
{
  const local = new Set([...speaks.values()].flatMap((l) => [...l]));
  const everywhere = new Set(["", "en", "es", "abbr", "iata", "icao"]);
  for await (const lines of zipLines(from.otherNames, "alternatenamesv2.txt")) for (const line of lines) {
    const tab = line.indexOf("\t") + 1;
    if (!ids.has(line.slice(tab, line.indexOf("\t", tab)))) continue;
    const [, id, lang, name, , , , old] = line.split("\t", 8) as string[];
    // People still say Barrow for Utqiagvik; abroad old names are a history book's.
    const former = old === "1";
    if ((former && lang !== "en") || !name || name.length > 45 || !(everywhere.has(lang!) || local.has(lang!))) continue;
    const mark = former ? "former" : everywhere.has(lang!) ? "" : lang;
    const had = others.get(id!);
    others.set(copy(id!), copy(`${had ? `${had}\n` : ""}${mark}\t${name}`));
  }
}
/** The folded other names of a place, without its own. */
function otherNames(id: string, name: string, cc: string): Set<string> {
  const own = nameKey(name);
  const out = new Set<string>();
  for (const line of others.get(id)?.split("\n") ?? []) {
    const [lang, n] = line.split("\t") as [string, string];
    if ((lang && !(lang === "former" ? cc === "US" : speaks.get(cc)?.has(lang))) || /\d{4,}/.test(n)) continue;
    const key = nameKey(n);
    if (key.length > 1 && key !== own) out.add(key);
  }
  return out;
}
const TYPE = / (?:National (?:Park(?: and Preserve)?|Monument|Memorial|Seashore|Lakeshore|Recreation Area|Forest)|State (?:Park|Forest|Beach|Recreation Area)|(?:International |Regional |Municipal |Intercontinental )?Airport)$/;
const landmarks = new Near<Entry>();

function landmark(f: string[], cc: string, region: number) {
  const [id, name, , list, lat, lon, , code] = f as [string, string, string, string, string, string, string, string];
  if (!name || /\d|\(historical\)|\bMarker\b/.test(name) || name.length > 60) return;
  const known = names(list).filter((n) => !/^https?:/.test(n)).length;
  const home = cc === "US";
  let weight = byFame(known);
  let kind: Kind = WATER.has(code) ? KIND.water : KIND.landmark;
  if (code === "AIRP") {
    kind = KIND.airport;
    const codes = names(list).filter((n) => /^[A-Z]{3}$/.test(n));
    // A terminal is a part of an airport (Heathrow has five here), but one with a code is the airport: "Boise Air Terminal".
    if ((/terminal/i.test(name) && !names(list).some((n) => /^(?:[A-Z]{3}|K[A-Z]{3})$/.test(n))) || (!codes.length && (!home || !/airport/i.test(name) || /private|ranch|farm|airstrip/i.test(name)))) return;
    weight = Math.min(180, byFame(known) + (codes.length ? 10 : -10) + (/international|intercontinental/i.test(name) ? 15 : 0));
  } else if (home) {
    if (/ Dam$|^Dam | Pit$|Sewage|Stock ?pond|Tailings|Wastewater|Site |Church|Cemetery/i.test(name)) return;
    if (code === "MT" || code === "CAPE" || code === "VAL" || code === "CHN" || code === "BAY") {
      if (known < 2) return;
    } else if ((code === "LK" || code === "RSV") && known < 1 && !/^Lake |Reservoir$/i.test(name)) return;
    if (/ State (Park|Recreation Area|Forest|Beach)| Lake$|^Lake /.test(name)) weight += 12;
  } else if (known < 12) return;
  if (/National (Park|Monument|Memorial|Seashore|Recreation Area|Lakeshore|Forest|Historic)/.test(name)) weight += /National Park$/.test(name) ? 35 : 15;
  weight = Math.min(kind === KIND.airport ? 180 : 165, weight);
  const key = nameKey(name);
  const beach = kind === KIND.landmark && (code === "BCH" || /\b(Beach(?:es)?|Seashore|Lakeshore)\b/.test(name));
  const same = landmarks.find(Number(lat), Number(lon), 15, (e) => e.region === region && keyOf(e.name) === key);
  if (same) {
    same.weight = Math.max(same.weight, weight);
    same.beach ||= beach;
    return;
  }
  const e: Entry = { name, lat: Number(lat), lon: Number(lon), weight, kind, region, county: 0, also: otherNames(id, name, cc), beach };
  // "Grand Canyon" is all of "Grand Canyon National Park" that anybody types.
  const core = nameKey(name.replace(TYPE, ""));
  if (core && core !== key && weight >= 70) e.core = new Set([core]);
  places.push(e);
  landmarks.add(e);
}

for (const f of kept) {
  const cls = f[6];
  const code = f[7]!;
  let cc = f[8]!;
  let a1 = f[10]!;
  if (cc in TERRITORIES) {
    a1 = cc;
    cc = "US";
  }
  const region = regionOf.get(`${cc}.${a1}`) ?? (cc ? countryRegion(cc) : 0);
  const lat = Number(f[4]);
  const lon = Number(f[5]);
  const n = Number(f[14]) || 0;
  const name = f[1]!;
  if (cls === "A") {
    if (code === "ADM1" || /^PCL/.test(code)) {
      const country = code !== "ADM1";
      if (country && f[8]! in TERRITORIES) continue;
      const also = otherNames(f[0]!, name, cc);
      if (country) countries[cc]?.words.push(...[...also].filter((w) => w.length > 3));
      else {
        const r = regions[region]!;
        if (r.cc === cc && r.name && (cc === "US" || cc === "CA" || cc === "MX" || cc === "GB" || cc === "AU" || n > 1_000_000)) r.words.push(...[...also].filter((w) => w.length > 3));
      }
      places.push({
        name: country ? (countries[cc]?.name ?? name) : name, lat, lon, kind: country ? KIND.country : KIND.state, region: countryRegion(cc), county: 0, also,
        // A state is seldom what somebody means who types the name of a city too.
        weight: country ? byPeople(countryPeople.get(cc) ?? n) - 15 : byPeople(n) - (cc === "US" ? 35 : 45),
      });
    }
    continue;
  }
  if (cls === "P") {
    // "Lyon 03": the numbered parts of a city.
    if (/^PPL[HQWR]$|^PPLCH$/.test(code) || (code === "PPLX" && /\d/.test(name))) continue;
    if (cc !== "US") {
      const capital = code === "PPLC" ? 8 : 0;
      places.push({ name, lat, lon, weight: n ? Math.min(250, byPeople(n) + capital) : 50, people: n, kind: code === "PPLX" ? KIND.part : KIND.place, region, county: 0, also: n >= 15_000 || capital ? otherNames(f[0]!, name, cc) : new Set([nameKey(f[2]!)].filter((k) => k && k !== nameKey(name))) });
      continue;
    }
    // At home: its people and other names go to the place the Census or the USGS has, however either writes it.
    const key = nameKey(name);
    const also = otherNames(f[0]!, name, cc);
    const known =
      near.find(lat, lon, 15, (e) => e.region === region && sameName(key, e)) ??
      near.find(lat, lon, 110, (e) => e.region === region && !e.centred && !!e.within && sameName(key, e) && flatKm(e, { lat, lon }) <= e.within) ??
      (n >= 5_000 ? near.find(lat, lon, 12, (e) => e.region === region && !!e.people && (also.has(keyOf(e.name)) || key.startsWith(`${keyOf(e.name)} `) || keyOf(e.name).startsWith(`${key} `)) && e.people > n / 2 && e.people < n * 2) : null);
    if (known) {
      if (!known.centred && known.within) centre(known, { lat, lon });
      else if (known.geoid && (n || code === "PPL")) other.set(known, [{ lat, lon }, ...(other.get(known) ?? [])]);
      if (key !== nameKey(known.name)) also.add(key);
      for (const a of also) if (a !== nameKey(known.name)) known.also.add(a);
      if (!known.people && n) {
        known.people = n;
        known.weight = Math.max(known.weight, byPeople(n));
      }
      // "San Buenaventura (Ventura)": what everybody calls it.
      if (nameKey(known.name) !== key && n >= 1_000 && known.also.has(key) && known.name.includes(name)) {
        known.also.add(nameKey(known.name));
        known.name = name;
        known.also.delete(key);
      }
    } else if (n >= 1 || code === "PPL") {
      const e: Entry = { name, lat, lon, weight: n ? byPeople(n) : UNCOUNTED - 3, people: n, kind: KIND.part, region, county: 0, also };
      places.push(e);
      near.add(e);
    }
    continue;
  }
  if (code === "AIRP" || WATER.has(code) || LAND.has(code)) landmark(f, cc, region);
}

/*
 * GeoNames has LeChee in Arizona twice, with the same people: at the Census town, and at a point the USGS has 200 km away.
 * They live in the town.
 */
{
  const towns = new Map<string, Set<number>>();
  for (const e of places) {
    if (!e.geoid || !e.people) continue;
    const k = `${e.region}|${keyOf(e.name)}`;
    towns.set(k, (towns.get(k) ?? new Set()).add(e.people));
  }
  for (const e of places)
    if (!e.geoid && e.kind === KIND.part && e.people && towns.get(`${e.region}|${keyOf(e.name)}`)?.has(e.people)) {
      e.people = 0;
      e.weight = UNCOUNTED;
    }
}

/*
 * The airports with scheduled flights are where the FAA has them, with their codes: GeoNames has St. George's old one,
 * closed since 2011, lacks the codes of twenty, and two airports altogether.
 */
{
  const LACKING: Record<string, [name: string, state: string]> = { HEF: ["Washington Manassas Airport", "VA"], INL: ["Falls International Airport", "MN"] };
  for (const flights of new Set(FLIGHTS.values())) {
    const codes = [...FLIGHTS].filter(([, f]) => f === flights).map(([c]) => c);
    const ours = (e: Entry) => e.kind === KIND.airport && regions[e.region]?.cc === "US";
    const known = landmarks.find(flights.lat, flights.lon, 12, (e) => ours(e) && codes.some((c) => e.also.has(c))) ?? landmarks.find(flights.lat, flights.lon, 1.5, ours);
    if (known) {
      for (const c of codes) known.also.add(c);
      const today = RENAMED[flights.code];
      if (today && today !== known.name) {
        const bare = (n: string) => nameKey(n.replace(TYPE, ""));
        console.log(`airport renamed: ${known.name} (${flights.code}) is ${today}`);
        // As good as its name, not a second one: it's what many still type, and it may have been the town's ("Silver City Airport").
        (known.nick ??= new Set()).add(nameKey(known.name));
        for (const n of [nameKey(known.name), nameKey(today)]) known.also.delete(n);
        known.core = new Set([...(known.core ?? []), bare(known.name), bare(today)].filter((c) => c && c !== nameKey(today)));
        known.name = today;
      }
      const km = flatKm(known, flights);
      if (km <= 1.5) continue;
      console.log(`airport moved: ${known.name} (${flights.code}) ${km.toFixed(1)} km to ${flights.lat}, ${flights.lon}`);
      known.lat = flights.lat;
      known.lon = flights.lon;
      continue;
    }
    const [name, state] = LACKING[flights.code] ?? [];
    if (!name) throw new Error(`No airport for ${flights.code}: name it in LACKING`);
    places.push({ name, lat: flights.lat, lon: flights.lon, weight: 80, kind: KIND.airport, region: regionOf.get(`US.${state}`)!, county: 0, also: new Set([...codes, ...(flights.code === "HEF" ? ["manassas regional airport", "manassas airport"] : [])]) });
    console.log(`airport added: ${name} (${flights.code})`);
  }
}

/* "London Heathrow Airport" is Heathrow: an airport's name without the city it begins with, too. */
{
  const big = new Map<string, Entry[]>();
  for (const e of places) if (e.kind === KIND.place && e.weight >= 140) big.set(keyOf(e.name), [...(big.get(keyOf(e.name)) ?? []), e]);
  for (const a of places) {
    if (a.kind !== KIND.airport || !a.core) continue;
    // What is left of "Tulsa International Airport" or "Dallas/Fort Worth" is a city, and the city is meant by it.
    const isTown = (core: string) => !!near.find(a.lat, a.lon, 60, (e) => sameName(core, e)) || !!big.get(core)?.some((c) => flatKm(a, c) < 60);
    for (const core of [...a.core]) {
      if (isTown(core)) a.core.delete(core);
      const bits = core.split(" ");
      for (let k = 1; k < bits.length; k++) {
        const rest = bits.slice(k).join(" ");
        if (rest.length > 3 && !isTown(rest) && big.get(bits.slice(0, k).join(" "))?.some((c) => flatKm(a, c) < 60)) a.core.add(rest);
      }
    }
  }
}

/* ---------- ZIP codes ---------- */

const byName = new Map<string, Entry[]>();
for (const e of places) {
  if (e.kind > KIND.part || regions[e.region]?.cc !== "US") continue;
  for (const k of new Set([keyOf(e.name), ...e.also])) {
    const list = byName.get(`${e.region}|${k}`);
    if (list) list.push(e);
    else byName.set(`${e.region}|${k}`, [e]);
  }
}
const zipAt = new Map<number, [number, number]>();
for (const z of table(unzip(from.zips, ".txt").toString("utf8"), "|")) zipAt.set(Number(z.GEOID), [Number(z.INTPTLAT), Number(z.INTPTLONG)]);
const zips = new Map<number, { lat: number; lon: number; name: string; region: number }>();
/** How far the middle of a ZIP code's area may be from where the post office is, or from its town. */
const ZIP_KM = 25;
const post = [["us", from.postal], ["pr", from.postalPR], ["gu", from.postalGU], ["vi", from.postalVI], ["mp", from.postalMP], ["as", from.postalAS]] as const;
for (const line of post.flatMap(([cc, file]) => unzip(file, `${cc}.txt`).toString("utf8").split("\n"))) {
  const c = line.split("\t");
  if (c[0]! in TERRITORIES) c[4] = c[0]!;
  const code = Number(c[1]);
  if (!code || !c[4]) continue;
  const region = regionOf.get(`US.${c[4]}`) ?? 0;
  const posted = { lat: Number(c[9]), lon: Number(c[10]) };
  const area = zipAt.get(code);
  let at = area ? { lat: area[0], lon: area[1] } : posted;
  // Some reach far into the wilds: the middle of Fairbanks' 99701 is 295 km north of Fairbanks, in the Brooks Range. The
  // people, and the weather they ask for, are in the town.
  const towns = byName.get(`${region}|${nameKey(c[2]!)}`) ?? [];
  if (flatKm(at, posted) > ZIP_KM && !towns.some((t) => flatKm(t, at) <= ZIP_KM)) {
    const town = towns.filter((t) => flatKm(t, posted) < 60).sort((a, b) => b.weight - a.weight)[0];
    at = town ?? posted;
  }
  zips.set(code, { lat: at.lat, lon: at.lon, name: c[2]!, region });
}
// What the post's list lacks: the nearest town.
for (const [code, [lat, lon]] of zipAt) {
  if (zips.has(code)) continue;
  const e = near.find(lat, lon, 25, (x) => x.kind === KIND.place);
  if (e) zips.set(code, { lat, lon, name: e.name, region: e.region });
}

/* ---------- On land ---------- */

/** Bases and stations of the armed forces abroad have ZIP codes too. */
const REMOTE = /^(AA|AE|AP|FM|MH|PW)$/;

/** Where in its degree, to about 100 m: how it is written, and so what has to be on land. */
const part = (v: number) => (Math.min(1023, Math.floor((v - Math.floor(v)) * 1024)) << 6) | 32;
const written = (p: { lat: number; lon: number }) => ({ lat: Math.floor(p.lat) + part(p.lat) / 65_536, lon: Math.floor(p.lon) + part(p.lon) / 65_536 });
{
  type Point = { lat: number; lon: number };
  type Fits = (p: Point) => boolean;
  const land = readLand(from, path.resolve(dir));
  const fromTown = readTowns(from.placeBounds);
  const dry: Fits = (p) => {
    const w = written(p);
    return land.dry(w.lat, w.lon);
  };
  /** On land, in the state, and in the county if there is one. */
  const within = (state: string, county?: string | null): Fits => (p) => {
    const w = written(p);
    return land.dry(w.lat, w.lon) && land.in(w.lat, w.lon, state, county);
  };
  /** What a place's point has to be: with its county first, else (it lies in several, or the list has an old one) without. */
  const wanted = (e: Entry): Fits[] => {
    const state = regions[e.region]!.short;
    if (!state) return [dry];
    if (e.kind === KIND.state) return [within(state)];
    if (e.kind === KIND.county) return [within(state, `${e.name}, ${state}`), within(state)];
    if (!e.geoid || !e.middle) return e.county ? [within(state, `${counties[e.county]}, ${state}`), within(state)] : [within(state)];
    const home = land.county(e.middle.lat, e.middle.lon);
    const inOwn = within(state);
    const inHome = within(state, home);
    // In the town itself any of its counties will do; beside it, on the shore or in a hole of the outline, only its own.
    return [(p) => inHome(p) || (inOwn(p) && fromTown(e.geoid!, written(p).lat, written(p).lon) === 0), inOwn];
  };
  /** The nearest point that will do in a widening spiral, up to `km`. */
  const nearest = (p: Point, fits: Fits, km: number) => {
    for (let ring = 1; ring * 0.1086 < km; ring++)
      for (let k = 0, n = ring * 6; k < n; k++) {
        const turn = (2 * Math.PI * k) / n;
        const q = { lat: p.lat + (ring * Math.sin(turn)) / 1024, lon: p.lon + (ring * Math.cos(turn)) / 1024 / Math.cos((p.lat * Math.PI) / 180) };
        if (fits(q)) return q;
      }
    return null;
  };
  let moved = 0;
  /** Whether there is a point for it. The strictest wish that can be had within a kilometre counts, else the last. */
  const move = (what: string, p: Point, wishes: Fits[], others: Point[]): boolean => {
    for (const [i, fits] of wishes.entries()) {
      if (fits(p)) return true;
      const last = i === wishes.length - 1;
      // A step back onto the shore or over the line; from farther out the town is where another list, or its county, has it.
      const step = nearest(p, fits, last ? 40 : 1);
      const to = (step && flatKm(step, p) < 0.6 ? step : null) ?? others.find((o) => fits(o) && (last || flatKm(o, p) < 1)) ?? step;
      if (!to) continue;
      const km = flatKm(p, to);
      if (km > 0.4) console.log(`moved: ${what} ${km.toFixed(1)} km from ${p.lat}, ${p.lon} to ${to.lat.toFixed(4)}, ${to.lon.toFixed(4)}`);
      Object.assign(p, { lat: to.lat, lon: to.lon });
      moved++;
      return true;
    }
    return false;
  };
  /** Where the most people of a county or town are. San Francisco County's middle is out by the Farallon Islands. */
  const heaviest = (of: (e: Entry) => boolean) => places.filter((e) => e.kind <= KIND.part && of(e)).sort((a, b) => b.weight - a.weight).slice(0, 1);
  const lost = (what: string) => {
    throw new Error(`${what} is in the water, and no land is near`);
  };
  // A town's point lies in the town, or right beside it: old Aurora is an island in the new one's outline. That decides
  // where the USGS and GeoNames have it miles apart.
  for (const e of places) {
    if (!e.geoid) continue;
    const fits = (p: { lat: number; lon: number }, km = 0) => {
      const w = written(p);
      return fromTown(e.geoid!, w.lat, w.lon) <= km && land.dry(w.lat, w.lon);
    };
    if (fits(e, 2)) continue;
    const to = other.get(e)?.find((o) => fits(o));
    if (!to) continue;
    if (flatKm(e, to) > 5) console.log(`into town: ${e.name}, ${regions[e.region]!.short} ${flatKm(e, to).toFixed(1)} km from ${e.lat}, ${e.lon} to ${to.lat}, ${to.lon}`);
    Object.assign(e, { lat: to.lat, lon: to.lon });
  }
  for (const e of places) if (regions[e.region]?.cc === "US" && (e.kind <= KIND.county || e.kind === KIND.state) && !REMOTE.test(regions[e.region]!.short)) {
    const what = `${e.name}, ${regions[e.region]!.short}`;
    const county = e.kind === KIND.county && !dry(e) ? countyOf.get(`${regions[e.region]!.short}|${e.name}`) : undefined;
    if (move(what, e, wanted(e), county ? heaviest((x) => x.county === county) : (other.get(e) ?? []))) continue;
    // A hamlet the USGS has on the wrong side of the world is left out.
    if (e.people || e.kind !== KIND.part) lost(what);
    console.log(`left out: ${what} (${e.lat}, ${e.lon})`);
    e.name = "";
  }
  for (const [code, z] of zips) if (!REMOTE.test(regions[z.region]!.short)) {
    const key = nameKey(z.name);
    const fits = within(regions[z.region]!.short);
    if (!regions[z.region]!.short || !fits(z)) {
      const town = heaviest((e) => e.region === z.region && sameName(key, e) && flatKm(e, z) < 60)[0];
      if (!move(`ZIP ${code}`, z, [fits], town ? [town] : [])) {
        console.log(`left out: ZIP ${code}, ${z.name}`); // Wake Island
        zips.delete(code);
      }
    }
  }
  console.log(`${moved} points moved onto their own land`);
  // To the weather service many a beach is in the sea, and whoever saved it would get the boats' warnings and not the
  // land's. The land beside it decides; an islet with none within 20 km stays where it is.
  let ashore = 0;
  for (const e of places) {
    const state = regions[e.region]!.short;
    if (!e.beach || regions[e.region]!.cc !== "US" || REMOTE.test(state)) continue;
    const own = state ? within(state) : dry;
    // Creeks as narrow as a street belong to the marine zone here: a few more points around it have to be dry.
    const fits: Fits = (p) => {
      const w = written(p);
      return own(p) && [-0.00025, 0.00025].every((y) => [-0.0003, 0.0003].every((x) => land.dry(w.lat + y, w.lon + x)));
    };
    if (fits(e)) continue;
    const to = nearest(e, fits, 20);
    const km = to ? flatKm(e, to) : 0;
    if (!to) console.log(`no land beside: ${e.name}, ${state} (${e.lat}, ${e.lon})`);
    else if (km > 1) console.log(`beach moved: ${e.name}, ${state} ${km.toFixed(1)} km from ${e.lat}, ${e.lon} to ${to.lat.toFixed(4)}, ${to.lon.toFixed(4)}`);
    if (!to) continue;
    Object.assign(e, to);
    ashore++;
  }
  console.log(`${ashore} beaches moved ashore`);
}

/*
 * In Puerto Rico people say the municipio, and mean its town: Vieques is the island's, not a quarter of the name in Loíza.
 */
for (const e of places) {
  if (regions[e.region]?.short !== "PR" || e.kind > KIND.part || !e.county || counties[e.county] !== `${e.name} Municipio`) continue;
  e.weight = Math.max(e.weight, 100) + 25;
}

/* ---------- Writing it ---------- */

const enc = new TextEncoder();
const list = places.filter((p) => p.name && nameKey(p.name) && Number.isFinite(p.lat) && Number.isFinite(p.lon) && p.region);
list.sort((a, b) => cellOf(a.lat, a.lon) - cellOf(b.lat, b.lon) || b.weight - a.weight || (a.name < b.name ? -1 : 1));
const count = list.length;
const cellCount = new Uint16Array(CELLS);
const zipNames: string[] = [];
const zipNameAt = new Map<string, number>();
const zipList = [...zips].sort((a, b) => a[0] - b[0]);
for (const [, z] of zipList) if (!zipNameAt.has(z.name)) zipNameAt.set(z.name, zipNames.push(z.name) - 1);
const allNames = [...list.map((p) => p.name), ...zipNames].map((n) => enc.encode(n.normalize("NFC").slice(0, 80)));
for (const p of list) cellCount[cellOf(p.lat, p.lon)]!++;

/** Where in a landmark's name people begin to type: "Tahoe" of "Lake Tahoe", not "of the Ozarks". */
const SKIP = new Set("the of and de la le du des el los las al del di da do state national international regional municipal county park lake mount mountain river creek airport field memorial historic site area recreation forest city town island bay beach point north south east west saint reservoir county parish borough".split(" "));
const words: { key: Uint8Array; place: number; how: number }[] = [];
list.forEach((p, i) => {
  const own = nameKey(p.name);
  words.push({ key: enc.encode(own), place: i, how: WORD.name });
  const seen = new Set([own]);
  for (const a of p.nick ?? [])
    if (!seen.has(a)) {
      seen.add(a);
      words.push({ key: enc.encode(a), place: i, how: WORD.name });
    }
  for (const a of p.core ?? [])
    if (!seen.has(a)) {
      seen.add(a);
      words.push({ key: enc.encode(a), place: i, how: WORD.core });
    }
  for (const a of p.also) if (!seen.has(a)) {
    seen.add(a);
    words.push({ key: enc.encode(a), place: i, how: WORD.other });
  }
  if (p.kind !== KIND.county && (p.weight < 70 || p.kind < KIND.airport) && (p.kind >= KIND.airport || !/^(lake|mount|fort|saint|port|the|el|la|los|las) /.test(own))) return;
  const bits = own.split(" ");
  for (let k = 1; k < bits.length; k++) {
    const end = bits.slice(k).join(" ");
    if (end.length > 3 && !SKIP.has(bits[k]!) && !seen.has(end)) {
      seen.add(end);
      words.push({ key: enc.encode(end), place: i, how: WORD.end });
    }
  }
});
words.sort((a, b) => Buffer.compare(a.key, b.key) || a.place - b.place);
const wordShare = new Uint8Array(words.length);
const wordRest = new Uint8Array(words.length);
const tails: Uint8Array[] = [];
words.forEach((w, i) => {
  const before = words[i - 1]?.key;
  let s = 0;
  if (before) while (s < 255 && s < before.length && s < w.key.length && before[s] === w.key[s]) s++;
  wordShare[i] = s;
  wordRest[i] = w.key.length - s;
  tails.push(w.key.subarray(s));
});

for (const r of regions) r.words = [...new Set(r.words)];
for (const c of Object.values(countries)) c.words = [...new Set(c.words)];
const day = (f: string) => statSync(f).mtime.toISOString().slice(0, 10);
const file = pack(
  {
    sources: {
      "U.S. Census Bureau Gazetteer": madeOn(from.places, ".txt"),
      "U.S. Census Bureau population estimates": day(from.population),
      "USGS Geographic Names Information System": madeOn(from.gnis, "domesticnames_national.txt"),
      GeoNames: madeOn(from.geonames, "allcountries.txt"),
    },
    regions,
    counties,
    countries,
  },
  {
    cellCount,
    lat: Uint16Array.from(list, (p) => part(p.lat)),
    lon: Uint16Array.from(list, (p) => part(p.lon)),
    weight: Uint8Array.from(list, (p) => Math.max(1, Math.min(250, p.weight))),
    kind: Uint8Array.from(list, (p) => p.kind),
    region: Uint16Array.from(list, (p) => p.region),
    county: Uint16Array.from(list, (p) => p.county),
    nameLen: Uint8Array.from(allNames, (n) => n.length),
    names: Buffer.concat(allNames),
    wordShare,
    wordRest,
    text: Buffer.concat(tails),
    wordPlace: Uint32Array.from(words, (w) => w.place),
    wordHow: Uint8Array.from(words, (w) => w.how),
    zipStep: Uint16Array.from(zipList, ([code], i) => code - (zipList[i - 1]?.[0] ?? 0)),
    zipLat: Uint16Array.from(zipList, ([, z]) => part(z.lat)),
    zipLon: Uint16Array.from(zipList, ([, z]) => part(z.lon)),
    zipCell: Uint16Array.from(zipList, ([, z]) => cellOf(z.lat, z.lon)),
    zipRegion: Uint16Array.from(zipList, ([, z]) => z.region),
    zipName: Uint32Array.from(zipList, ([, z]) => count + zipNameAt.get(z.name)!),
  },
);
const packed = brotliCompressSync(file, { params: { [constants.BROTLI_PARAM_QUALITY]: Number(process.env.QUALITY ?? 11), [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: file.length } });
writeFileSync(OUT, packed);
const kinds = Object.entries(KIND).map(([k, v]) => `${k} ${list.filter((p) => p.kind === v).length}`);
console.log(`${count} places (${kinds.join(", ")}), ${words.length} words, ${zipList.length} ZIP codes: ${(file.length / 1e6).toFixed(1)} MB, packed ${(packed.length / 1e6).toFixed(1)} MB`);
