import type { LatLon } from "../geo";
import { FLIGHTS, type Flights } from "./flights";
import { cellOf, CELLS, KIND, type Kind, type PlaceList, WORD } from "./format";
import { fold, nameKey, spellOut } from "./text";

/** A place as the search shows it (Place in lib/api/open-meteo). */
export interface FoundPlace {
  id: string;
  name: string;
  region: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  /** A town beside it, where name, county and state don't tell it from another in the list ("Page"). */
  beside?: string;
}

/*
 * What a place scores for some typed words: its weight (30 for every tenfold in people, format.ts), and these.
 * So a town typed in full goes before a hundred times bigger one that only begins like it.
 */
const WHOLE = 60;
const WHOLE_WORDS = 15;
/** With the state typed too: "Barrow Alaska" is Utqiagvik. */
const OTHER_NAME = -30;
/** Where a town has the name, that one is meant: "Canton" is one of ours, not Guangzhou. */
const OTHER_NAME_ALONE = -75;
const OTHER_NAME_BEGUN = -75;
/** Unless it is a village beside a world city: "Filadelfia" is Philadelphia, not one in Piedmont. */
const FAR_BIGGER = 70;
/** Three or four letters that are an airport's code, and no town's name: "LAX". */
const AIRPORT_CODE = 60;
/**
 * The code of an American airport with scheduled flights (flights.ts) counts as much as a town of 10,000 people by that
 * name, however small the airport: it comes first, or right behind a town of exactly that name that is bigger or next door.
 * "ORD" is O'Hare and not Ord, Nebraska, except to somebody within some 70 km of Ord; "Katy" is the town in Texas.
 */
const FLIGHTS_CODE = 120;
/** How far the FAA's position may be from the list's for the airport with that code. */
const CODED_KM = 3;
/** A town of a hundred people. */
const TOWN = 60;
const NAME_END = -55;
/** "Norman OK": what the state is worth, typed out and half typed. */
const IN_REGION = 70;
const IN_REGION_BEGUN = 40;
/** With the state typed out, the name before it is finished: "Franklin TX" is Franklin, not El Paso, which was called so once, and "Jackson NC" not Jacksonville. */
const NAMED_SO = 50;
/** And with a state it is a town that is meant, sooner than a cape or a park. */
const TOWN_IN_STATE = 20;
/** "Capitol Hill Seattle". */
const BY_CITY = 60;
const BY_CITY_KM = 40;
/** "Denver airport": the word says what is meant. */
const OF_KIND = 40;
/**
 * And then the airport is meant that people fly from, not the one most is written about: with scheduled flights an
 * airport weighs this, and 12 for every tenfold in passengers. Around a city, one without weighs less than any with.
 */
const FLOWN_FROM = 130;
const PER_TENFOLD = 12;
/** One with the city's name goes before a neighbour's, however big: "Newark airport" isn't JFK. */
const CALLED_SO = 60;
/** A town's own field, where nobody flies from the town: before any with flights elsewhere, but not before another town's of the name next door. */
const OWN_FIELD = 122;
/** Whoever types a city of this weight (200,000 people) and "airport" is nearly always asking about a flight: "Arlington airport" is Dallas/Fort Worth, and Arlington's own field second. */
const FLIGHT_MEANT = 159;
/** Fields anybody may land on have these names or weigh this much. The rest are mostly private strips: in a small town one may be the field all the same, in a city it isn't. */
const OPEN = /\b(?:Municipal|Regional|County|Executive|City|Metropolitan|International|Memorial)\b/;
const KNOWN_FIELD = 60;
const BASE = /\b(?:Air (?:National Guard|Force|Reserve)|Space Force|Naval|Army|Marine Corps|Joint Reserve|Coast Guard)\b/;
/** An airport this near (km) the middle of a town of 10,000 people is in it; in a city of a million it may be 12 km further out. */
const IN_TOWN_KM = 5;
const WIDER_KM = 0.2;
/** Next door, in the same part of the country, in the same country. */
const nearness = (km: number) => 95 * Math.exp(-km / 45) + 20 * Math.exp(-km / 800);
/** Nobody says from where they ask; most are in the United States. */
const MOSTLY_US = 12;
/** Somebody looking at America who types "St. Petersburg" means Florida's. */
const SAME_COUNTRY = 40;
const MOST_NEAR = 115 + SAME_COUNTRY;
/** What each slip in the typing costs, more in a short word, where one slip makes another name. */
const slipCost = (length: number) => (length <= 5 ? 70 : length <= 6 ? 58 : 45);
const slipsAllowed = (length: number) => (length < 4 ? 0 : length < 8 ? 1 : 2);
/** People seldom get the first letter wrong. */
const FIRST_LETTER = 25;
/** A place found by its exact name with this weight (about 10,000 people) isn't doubted. */
const SURE = 120;

/** A town of a thousand people: with one slip found, two aren't looked for. */
const KNOWN = 90;

/** Two places of a name nearer to each other than this are one, from two lists. */
const SAME_TOWN_KM = 5;
/** Seven times the people. */
const NOT_FAR_BIGGER = 25;

/** Several more than are shown, for those that turn out to be the same place. */
const KEEP = 24;

interface Wish {
  text: string;
  bonus: number;
  regions?: Set<number>;
  countries?: Set<string>;
  /** Around a city: the middle, how far, its country and its name, how far (km) it reaches itself, and whether it has 200,000 people. */
  around?: LatLon & { km: number; cc: string; name: string; wide: number; big: boolean };
  kind?: Kind;
  /** The towns of the name in `text`, where an airport is asked for. */
  homes?: LatLon[];
  /** Only the whole name: "West Hartford" isn't West Springfield near Hartford, "Los Angeles" not Los Angeles County. */
  whole?: boolean;
}

const KM = 111.2;
/** From the middle of a square degree to its corner. */
const HALF_CELL_KM = 80;
/** Good enough for "nearer": flat, and across the date line. */
function roughKm(a: LatLon, lat: number, lon: number): number {
  const dx = Math.abs(a.lon - lon);
  return KM * Math.hypot(a.lat - lat, Math.min(dx, 360 - dx) * Math.cos((((a.lat + lat) / 2) * Math.PI) / 180));
}

const utf8 = new TextEncoder();

/** In Spanish, in the order the English names have: "condado de Cleveland" is "cleveland county". */
const SPANISH: [RegExp, string][] = [
  [/^aeropuerto (?:internacional )?(?:de(?: la| el| los| las)? |del )?(.+)$/, "$1 airport"],
  [/^condado (?:de |del )?(.+)$/, "$1 county"],
  [/^parque nacional (?:de |del )?(.+)$/, "$1 national park"],
  [/^lago (.+)$/, "lake $1"],
];

export function placeSearch(list: PlaceList) {
  const { head, weight, kind, region, cells, wordShare, wordPlace, wordHow } = list;
  /** The word the search is at. A search runs through without a pause, so one reader does for all. */
  const reader = list.reader();
  const bytes = reader.word;

  /* ---------- The list ---------- */

  /** The square degree of each place. */
  const cellAt = new Uint16Array(list.count);
  for (let c = 0; c + 1 < cells.length; c++) cellAt.fill(c, cells[c]!, cells[c + 1]!);
  const inCell = (cell: number, y: number, x: number): LatLon => ({ lat: Math.floor(cell / 360) - 90 + y / 65_536, lon: (cell % 360) - 180 + x / 65_536 });
  const at = (place: number) => inCell(cellAt[place]!, list.lat(place), list.lon(place));
  const nameOf = (i: number) => list.name(i).normalize("NFC");

  /** The first word that isn't before `key`; with `after`, the first behind all that begin with it. */
  function bound(key: Uint8Array, after: boolean): number {
    const before = () => {
      const n = Math.min(key.length, reader.length);
      for (let i = 0; i < n; i++) if (bytes[i] !== key[i]) return bytes[i]! < key[i]!;
      return n < key.length || after;
    };
    let i = reader.near(before);
    for (reader.open(i); i < list.words && before(); ) if (++i < list.words) reader.next();
    return i;
  }

  /* ---------- States and countries by name ---------- */

  const regionWords = new Map<string, number[]>();
  head.regions.forEach((r, i) => {
    for (const w of r.words) regionWords.set(w, [...(regionWords.get(w) ?? []), i]);
  });
  // Two letters that are Canada's too: "Tijuana BC".
  for (const [short, name] of [["bc", "Baja California"], ["bcs", "Baja California Sur"]] as const) {
    const i = head.regions.findIndex((r) => r.cc === "MX" && r.name === name);
    if (i > 0) regionWords.set(short, [...(regionWords.get(short) ?? []), i]);
  }
  const countryWords = new Map<string, string[]>();
  for (const [cc, c] of Object.entries(head.countries)) for (const w of c.words) countryWords.set(w, [...(countryWords.get(w) ?? []), cc]);
  /** The states whose names people begin to type behind a town's. */
  const homeWords = [...regionWords].filter(([w, list]) => w.length > 2 && list.some((i) => head.regions[i]!.cc === "US" || head.regions[i]!.cc === "CA"));
  const countryNames = [...countryWords.keys()].filter((w) => w.length > 3);

  /** The states and countries `words` names, or begins to name. */
  function regionsFor(words: string): (Pick<Wish, "regions" | "countries"> & { begun: boolean }) | null {
    const regions = regionWords.get(words);
    const countries = countryWords.get(words);
    if (regions || countries) return { regions: new Set(regions), countries: new Set(countries), begun: false };
    const begun = new Set(homeWords.filter(([w]) => w.startsWith(words)).flatMap(([, list]) => list.filter((i) => head.regions[i]!.cc === "US" || head.regions[i]!.cc === "CA")));
    const abroad = new Set(words.length > 2 ? countryNames.filter((w) => w.startsWith(words)).flatMap((w) => countryWords.get(w)!) : []);
    if (begun.size || abroad.size) return { regions: begun, countries: abroad, begun: true };
    if (words.length < 6) return null;
    const meant = homeWords.filter(([w]) => slips(words, w) === 1).flatMap(([, list]) => list);
    return meant.length ? { regions: new Set(meant), countries: new Set(), begun: true } : null;
  }

  /** "condado de cleveland ok" → "cleveland county ok": what it is stays with the name, before the state. */
  function fromSpanish(typed: string): string {
    const known = SPANISH.find(([from]) => from.test(typed));
    if (!known) return typed;
    const words = typed.split(" ");
    for (let k = 1; k <= Math.min(3, words.length - 2); k++) {
      const where = words.slice(-k).join(" ");
      const name = words.slice(0, -k).join(" ");
      if ((regionWords.has(where) || countryWords.has(where)) && known[0].test(name)) return `${name.replace(...known)} ${where}`;
    }
    return typed.replace(...known);
  }

  /* ---------- What was typed, read every way that makes sense ---------- */

  /** The biggest city of exactly this name, of 50,000 people or more, or in these states and countries of a thousand. */
  function city(name: string, where?: Pick<Wish, "regions" | "countries">): Wish["around"] | null {
    const least = where ? KNOWN : 140;
    const there = (p: number) => !where || !!where.regions?.has(region(p)) || !!where.countries?.has(head.regions[region(p)]!.cc);
    const key = utf8.encode(spellOut(name));
    let best = -1;
    const start = bound(key, false);
    const to = bound(key, true);
    if (start < to) reader.open(start);
    for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) {
      const p = wordPlace(i);
      if (kind[p] === KIND.place && weight[p]! >= least && there(p) && (best < 0 || weight[p]! > weight[best]!)) best = p;
    }
    return best < 0 ? null : { ...at(best), km: BY_CITY_KM, cc: head.regions[region(best)]!.cc, name, wide: IN_TOWN_KM + WIDER_KM * Math.max(0, weight[best]! - SURE), big: weight[best]! >= FLIGHT_MEANT };
  }

  function readings(typed: string, comma: number): Wish[] {
    const out: Wish[] = [];
    const add = (name: string, rest: Omit<Wish, "text">) => {
      const long = spellOut(name, false);
      out.push({ text: long, ...rest });
      const whole = spellOut(name);
      if (whole !== long) out.push({ text: whole, ...rest });
      const side = /^([nsew]) (?=.)/.exec(long);
      if (side) out.push({ text: long.replace(side[1]!, { n: "north", s: "south", e: "east", w: "west" }[side[1]!]!), ...rest });
    };
    add(typed, { bonus: 0 });
    const airport = /^(.+) (?:international )?(?:airport|intl|airfield)$/.exec(typed)?.[1];
    if (airport) {
      add(airport, { bonus: OF_KIND, kind: KIND.airport });
      const around = city(airport);
      if (around) out.push({ text: "", bonus: OF_KIND, kind: KIND.airport, around });
    }
    // "portland airport me", "portland me airport": the state is said of the city, so it's the one there whose airport is meant.
    const [, name, after] = /^(.+?) (?:(?:international|intl) )?(?:airport|airfield)(?: (.+))?$/.exec(typed) ?? [];
    // "West Virginia airport" is no town called West.
    if (name && (after || !regionWords.has(name))) {
      const bits = name.split(" ");
      const splits = after ? [[name, after] as const] : [1, 2, 3].filter((k) => k < bits.length).map((k) => [bits.slice(0, -k).join(" "), bits.slice(-k).join(" ")] as const);
      for (const [town, where] of splits) {
        const r = regionsFor(where);
        if (!r || (r.begun && !after)) continue;
        const { regions, countries } = r;
        const bonus = OF_KIND + (r.begun ? IN_REGION_BEGUN : IN_REGION);
        add(town, { bonus, kind: KIND.airport, regions, countries });
        const around = city(town, r);
        // Cincinnati's is in Kentucky and Washington's in Virginia: the city has to be in the state, not its airport.
        if (around) out.push({ text: "", bonus, kind: KIND.airport, around });
      }
    }
    let words = typed.split(" ");
    let abroad: Set<string> | undefined;
    // "norman oklahoma usa": the country first, then the state.
    for (let k = Math.min(3, words.length - 2); k >= 1 && !abroad; k--) {
      const where = words.slice(-k).join(" ");
      const cc = countryWords.get(where);
      // Puerto Rico and Guam are in the list of countries, but their towns are in the United States.
      if (cc && !regionWords.get(where)?.some((i) => head.regions[i]!.cc === "US")) {
        abroad = new Set(cc);
        words = words.slice(0, -k);
        add(words.join(" "), { bonus: IN_REGION, countries: abroad, regions: new Set() });
      }
    }
    for (let k = 1; k <= Math.min(5, words.length - 1); k++) {
      const name = words.slice(0, -k).join(" ");
      const where = words.slice(-k).join(" ");
      if (comma > 0 && name.length < comma) break;
      const r = regionsFor(where);
      if (r) add(name, { bonus: r.begun ? IN_REGION_BEGUN : IN_REGION, regions: r.regions, countries: r.countries, whole: r.begun });
      const around = k <= 3 && where.length > 3 ? city(where) : null;
      if (around) add(name, { bonus: BY_CITY, around, whole: true });
    }
    return out;
  }

  /** What each American airport with scheduled flights weighs when an airport is asked for. Worked out when the first is. */
  let flown: Map<number, number> | undefined;
  function flownFrom(): Map<number, number> {
    if (!flown) {
      flown = new Map();
      for (const flights of new Set(FLIGHTS.values())) {
        const { airport } = byCode(flights.code.toLowerCase(), flights);
        if (airport !== undefined) flown.set(airport, FLOWN_FROM + PER_TENFOLD * Math.log10(Math.max(1, flights.passengers)));
      }
    }
    return flown;
  }

  /* ---------- Looking ---------- */

  /** Kept from search to search, as making one each time costs more memory than the list. */
  const atMost = new Float32Array(CELLS);

  return { search, townWeight };

  /** How much the biggest town of exactly this name weighs, 0 without one. */
  function townWeight(query: string): number {
    const key = utf8.encode(nameKey(query));
    const to = bound(key, true);
    return Math.max(0, ...townsCalled(key, bound(key, false), to).map((p) => weight[p]!));
  }

  function search(query: string, near?: LatLon | null, limit = 8): FoundPlace[] {
    const zip = /(?:^|\s)(\d{5})(?:[- ]?\d{4})?$/.exec(query.trim());
    if (zip) return zips(Number(zip[1]), 1);
    if (/^\d{3,4}$/.test(query.trim())) return begunZips(query.trim(), limit, near);
    const folded = fold(query.slice(0, 80));
    if (!folded) return [];
    const typed = fromSpanish(folded);
    const comma = query.includes(",") ? fold(query.slice(0, query.indexOf(","))).length : 0;

    const home = near ? countryAt(near) : "";
    /** No place in a square degree is nearer than this counts: worked out once for each, it rules most places out. */
    if (near) atMost.fill(0);
    const nearnessIn = (cell: number) => {
      let v = atMost[cell]!;
      if (!v) atMost[cell] = v = nearness(Math.max(0, roughKm(near!, Math.floor(cell / 360) - 89.5, (cell % 360) - 179.5) - HALF_CELL_KM)) + 0.01;
      return v;
    };
    const best = new Map<number, number>();
    let least = -Infinity;
    /** Whether something fits so well that it needs no second look for mistakes in the typing. */
    let sure = false;
    const note = (place: number, score: number) => {
      const had = best.get(place);
      if (had !== undefined) {
        if (score > had) best.set(place, score);
        return;
      }
      if (best.size >= KEEP * 4) {
        const sorted = [...best].sort((a, b) => b[1] - a[1]).slice(0, KEEP);
        best.clear();
        for (const [p, s] of sorted) best.set(p, s);
        least = sorted.at(-1)![1];
      }
      if (score > least) best.set(place, score);
    };
    const fits = (place: number, wish: Wish) => {
      if (wish.kind !== undefined && kind[place] !== wish.kind) return false;
      if (wish.regions || wish.countries) {
        const r = region(place);
        if (!wish.regions?.has(r) && !wish.countries?.has(head.regions[r]!.cc)) return false;
        // "Oklahoma, Oklahoma" is the city.
        if (kind[place] === KIND.state || kind[place] === KIND.country) return false;
      }
      if (wish.around) {
        const p = at(place);
        if (roughKm(wish.around, p.lat, p.lon) > wish.around.km) return false;
      }
      return true;
    };
    /** What it counts to be where the search is made from. */
    const here = (p: LatLon, cc: string) => (near ? nearness(roughKm(near, p.lat, p.lon)) + (cc === home ? SAME_COUNTRY : 0) : cc === "US" ? MOSTLY_US : 0);
    const consider = (place: number, wish: Wish, match: number): boolean => {
      const flights = wish.kind === KIND.airport ? flownFrom().get(place) : undefined;
      const homes = flights && match > 0 ? wish.homes : undefined;
      // San José's is called after a Norman, too: the name counts where a town has it.
      const calledSo = !!homes?.some((h) => roughKm(h, at(place).lat, at(place).lon) <= BY_CITY_KM);
      const plain = (flights ? flights + (calledSo ? CALLED_SO : 0) : weight[place]!) + wish.bonus + match;
      if (plain + MOST_NEAR <= least || (near && plain + SAME_COUNTRY + nearnessIn(cellAt[place]!) <= least) || !fits(place, wish)) return false;
      note(place, plain + here(at(place), head.regions[region(place)]!.cc));
      return true;
    };

    const wishes = readings(typed, comma);
    // Now, as working it out moves the one reader, which the search is in the middle of later on.
    if (wishes.some((w) => w.kind === KIND.airport)) flownFrom();
    /** All that was typed is one known place's name: "Lake Michigan" isn't Lake in Michigan, nor "West Virginia" a West something in Virginia. The first reading, so known before the others. */
    let whole = false;
    for (const wish of wishes) {
      if (!wish.text) {
        // Any of the kind around a city ("Atlanta airport"). All are as near as the city is: it was asked for, not the nearest of them.
        for (const [place, weighs] of ofCity(wish.around!)) {
          if (!fits(place, wish)) continue;
          note(place, weighs + wish.bonus + WHOLE + here(wish.around!, wish.around!.cc));
          sure = true;
        }
        continue;
      }
      const key = utf8.encode(wish.text);
      const to = bound(key, true);
      const start = bound(key, false);
      if (wish.kind === KIND.airport) wish.homes = townsCalled(key, start, to).map(at);
      /** How much the biggest town of exactly this name weighs. */
      let town = 0;
      if (start < to) reader.open(start);
      for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) if (wordHow[i] === WORD.name && kind[wordPlace(i)]! <= KIND.part) town = Math.max(town, weight[wordPlace(i)]!);
      const code = town < TOWN && !wish.bonus && /^[a-z]{3,4}$/.test(wish.text);
      if (start < to) reader.open(start);
      for (let i = start; i < to; i++, i < to && reader.next()) {
        const length = reader.length;
        const how = wordHow[i]!;
        const full = length === key.length;
        const words = full || bytes[key.length] === 32;
        if (wish.whole && !full) continue;
        // Short other names are codes: "OKC" is one, "OK" isn't the beginning of it.
        if (how === WORD.other && !full && length < 5) continue;
        const place = wordPlace(i);
        // "Grand Canyon" isn't half of "Grand Canyon State".
        if (how === WORD.other && !full && (kind[place] === KIND.state || kind[place] === KIND.country)) continue;
        const named = full && how === WORD.name && wish.bonus === IN_REGION && !!wish.regions?.size && !whole;
        if (full && how !== WORD.end && !wish.bonus && weight[place]! >= SURE) whole = true;
        const other = code && full && kind[place] === KIND.airport ? AIRPORT_CODE : !full ? OTHER_NAME_BEGUN : !wish.bonus && town + FAR_BIGGER >= weight[place]! ? OTHER_NAME_ALONE : kind[place]! > KIND.part ? OTHER_NAME_ALONE : OTHER_NAME;
        const match = (full ? WHOLE : words ? WHOLE_WORDS : 0) + (named ? NAMED_SO : whole && wish.regions ? -NAMED_SO : 0) + (wish.bonus === IN_REGION && kind[place]! <= KIND.part ? TOWN_IN_STATE : 0) + (how === WORD.other ? other : how === WORD.end ? NAME_END : 0);
        // "springfi" is on its way to a known place, too, and has no mistake in it.
        if (consider(place, wish, match) && how !== WORD.end && (weight[place]! >= SURE || (full && wish.regions))) sure = true;
      }
    }
    if (!sure) {
      // "gutherie ok": with the state typed out, the whole isn't one name with a mistake in it.
      const inPlace = wishes.some((w) => w.bonus === IN_REGION);
      const tried = new Set<string>();
      const wanted = wishes.filter((w) => {
        const id = `${w.text}|${w.regions ? [...w.regions].join() : ""}|${w.countries ? [...w.countries].join() : ""}|${w.kind}`;
        if (w.around || tried.has(id) || tried.size >= 5 || (inPlace && !w.regions && !w.countries)) return false;
        tried.add(id);
        return true;
      });
      // One slip first: looking for two takes several times as long.
      for (let slack = 1; slack <= 2; slack++) {
        let found = false;
        for (const wish of wanted)
          if (slipsAllowed(wish.text.length) >= slack) mistyped(wish, slack, (place, w, match) => (found = (consider(place, w, match) && weight[place]! >= KNOWN) || found));
        if (found) break;
      }
    }
    const sorted = [...best].sort((a, b) => b[1] - a[1]);
    const flights = FLIGHTS.get(typed);
    if (!flights) return shown(sorted, limit);
    const { airport, towns } = byCode(typed, flights);
    if (airport === undefined) return shown(sorted, limit);
    const [town] = towns.map((p): [number, number] => [p, weight[p]! + here(at(p), head.regions[region(p)]!.cc)]).sort((a, b) => b[1] - a[1]);
    const before = town && town[1] > FLIGHTS_CODE + here(flights, "US") ? [town] : [];
    const rest = sorted.filter(([p]) => p !== airport && p !== before[0]?.[0]);
    const found = shown([[airport, 0]], 1)[0]!;
    const others = shown([...before, ...rest], limit - 1);
    return [...others.slice(0, before.length), found, ...others.slice(before.length)];
  }

  /** The towns of exactly this name, among the words from `start` to `to`. */
  function townsCalled(key: Uint8Array, start: number, to: number): number[] {
    const towns: number[] = [];
    if (start < to) reader.open(start);
    for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) if (wordHow[i] === WORD.name && kind[wordPlace(i)]! <= KIND.part) towns.push(wordPlace(i));
    return towns;
  }

  /** The airport of a code in the list, if it's there, and the towns whose name is spelled like it. */
  function byCode(typed: string, flights: Flights): { airport?: number; towns: number[] } {
    const key = utf8.encode(typed);
    const towns: number[] = [];
    let airport: number | undefined;
    let least = CODED_KM;
    const to = bound(key, true);
    const start = bound(key, false);
    if (start < to) reader.open(start);
    for (let i = start; i < to && reader.length === key.length; i++, i < to && reader.next()) {
      const p = wordPlace(i);
      if (kind[p] === KIND.airport) {
        // Others abroad have some of the codes, too.
        const q = at(p);
        const km = roughKm(flights, q.lat, q.lon);
        if (km < least) {
          least = km;
          airport = p;
        }
      } else if (wordHow[i] === WORD.name && kind[p]! <= KIND.part) towns.push(p);
    }
    return { airport, towns };
  }

  /**
   * The airports around a city, and what each weighs. Where people fly from the city itself, by its passengers. A town
   * without flights has its own field first ("Norman airport"), then the nearest with flights.
   */
  function ofCity(city: NonNullable<Wish["around"]>): [place: number, weighs: number][] {
    const called = ` ${spellOut(city.name)} `;
    const found: { place: number; km: number; flights?: number; named: boolean; open: boolean; own: boolean }[] = [];
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(city.lat + y, city.lon + x);
        for (let place = cells[c]!; place < cells[c + 1]!; place++) {
          if (kind[place] !== KIND.airport) continue;
          const p = inCell(c, list.lat(place), list.lon(place));
          const km = roughKm(city, p.lat, p.lon);
          if (km > city.km) continue;
          const named = ` ${nameKey(nameOf(place))} `.includes(called);
          const flights = flownFrom().get(place);
          const open = weight[place]! >= KNOWN_FIELD || OPEN.test(nameOf(place));
          // Nobody lands at a base, and a field beside the next town is that one's: Fullerton's isn't Anaheim's.
          const own = flights ? named || km <= city.wide : (open || city.wide === IN_TOWN_KM) && !BASE.test(nameOf(place)) && (named || (km <= city.wide && !nearerTown(p, km)));
          found.push({ place, km, flights, named, open, own });
        }
      }
    const flownHere = city.cc !== "US" || !found.some((a) => a.own) || found.some((a) => a.flights && a.own);
    const byFlights = (flights: number, named: boolean) => flights + (named ? CALLED_SO : 0);
    const first = city.big ? Math.max(0, ...found.map((a) => (a.flights ? byFlights(a.flights, a.named) : 0))) : 0;
    return found.map(({ place, km, flights, named, open, own }) => {
      // Of an airport over the border from one of our cities it isn't known here whether people fly from it: Laredo's own comes first.
      const known = city.cc === "US" ? Math.min(weight[place]!, FLOWN_FROM - 1) : weight[place]!;
      if (!flownHere && first && own) return [place, first - 1 + known / 1000];
      if (flownHere || first) return [place, flights ? byFlights(flights, named) : known];
      if (flights) return [place, OWN_FIELD - 1 - km]; // at least 69, more than what follows
      return [place, own ? OWN_FIELD + (known + (named ? 60 : 0) + (open ? 40 : 0) - 2 * km) / 8 : known / 2.5];
    });
  }

  /** Whether a town of 10,000 people or more is nearer than `km`. */
  function nearerTown(p: LatLon, km: number): boolean {
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(p.lat + y, p.lon + x);
        // The biggest are first in each square.
        for (let i = cells[c]!; i < cells[c + 1]! && weight[i]! >= SURE; i++) if (kind[i] === KIND.place && roughKm(p, inCell(c, list.lat(i), list.lon(i)).lat, inCell(c, list.lat(i), list.lon(i)).lon) < km - 0.1) return true;
      }
    return false;
  }

  /** The country of the nearest town. */
  function countryAt(p: LatLon): string {
    let nearest = Infinity;
    let cc = "";
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(p.lat + y, ((p.lon + x + 540) % 360) - 180);
        for (let i = cells[c]!; i < cells[c + 1]!; i++) {
          if (kind[i] !== KIND.place) continue;
          const q = inCell(c, list.lat(i), list.lon(i));
          const km = roughKm(p, q.lat, q.lon);
          if (km < nearest) {
            nearest = km;
            cc = head.regions[region(i)]!.cc;
          }
        }
      }
    return cc;
  }

  /**
   * Every word within a slip or two of what was typed (a letter wrong, missing, too many or two swapped), or that
   * begins like that. The words are sorted, so the table of slips is only worked out for the letters that differ from
   * the word before, and all that begin with letters already too far off are passed over.
   */
  function mistyped(wish: Wish, slack: number, consider: (place: number, wish: Wish, match: number) => void) {
    const key = utf8.encode(wish.text);
    const m = key.length;
    const wide = m + 1;
    const deep = m + slack + 1;
    const table = new Uint8Array((deep + 1) * wide);
    for (let j = 0; j <= m; j++) table[j] = j;
    const cost = slipCost(m);
    let known = 0; // how many letters the table holds
    let dead = 0; // that many letters are already too far off
    // Two slips with the first letter among them are too rare to go through all the words for.
    const begins = slack > 1 ? key.subarray(0, 1) : null;
    const end = begins ? bound(begins, true) : list.words;
    const begin = begins ? bound(begins, false) : 0;
    if (begin < end) reader.open(begin);
    for (let i = begin; i < end; i = dead ? reader.skip(dead, end) : i + 1, i < end && reader.next()) {
      const share = wordShare[i]!;
      const length = reader.length;
      const same = Math.min(share, known);
      known = same;
      dead = 0;
      const deepest = Math.min(length, deep);
      for (let d = same + 1; d <= deepest; d++) {
        const c = bytes[d - 1]!;
        const row = d * wide;
        // Only what is at most `slack` letters off the diagonal can still be right; around that, "too far off".
        const low = Math.max(1, d - slack);
        const high = Math.min(m, d + slack);
        table[row + low - 1] = low === 1 ? Math.min(255, d) : 255;
        if (high < m) table[row + high + 1] = 255;
        let min = table[row + low - 1]!;
        for (let j = low; j <= high; j++) {
          const hit = key[j - 1] === c;
          let v = Math.min(table[row - wide + j - 1]! + (hit ? 0 : 1), table[row - wide + j]! + 1, table[row + j - 1]! + 1);
          if (!hit && d > 1 && j > 1 && key[j - 2] === c && key[j - 1] === bytes[d - 2]) v = Math.min(v, table[row - 2 * wide + j - 2]! + 1);
          table[row + j] = v;
          if (v < min) min = v;
        }
        known = d;
        if (min > slack) {
          dead = d;
          break;
        }
      }
      const reached = known;
      if (wordHow[i] === WORD.other && length < 5) continue;
      const first = bytes[0] === key[0] ? 0 : FIRST_LETTER;
      const whole = !dead && Math.abs(length - m) <= slack ? table[length * wide + m]! : 255;
      if (whole <= slack) {
        consider(wordPlace(i), wish, WHOLE - whole * cost - first + (wordHow[i] === WORD.other ? OTHER_NAME_ALONE : wordHow[i] === WORD.end ? NAME_END : 0));
        continue;
      }
      let begun = 255;
      for (let d = Math.max(1, m - slack); d <= reached; d++) begun = Math.min(begun, table[d * wide + m]!);
      if (begun <= slack && m > 4) consider(wordPlace(i), wish, -begun * cost - first + (wordHow[i] === WORD.name ? 0 : NAME_END));
    }
  }

  /* ---------- What is shown ---------- */

  function shown(sorted: [number, number][], limit: number): FoundPlace[] {
    const out: (FoundPlace & { place: number })[] = [];
    const town = (place: number) => kind[place]! <= KIND.part;
    for (const [place] of sorted) {
      const p = at(place);
      const r = head.regions[region(place)]!;
      const found: (typeof out)[number] = {
        place,
        id: `own-${place}`,
        name: nameOf(place),
        region: r.name,
        country: kind[place] === KIND.country ? "" : (head.countries[r.cc]?.name ?? ""),
        countryCode: r.cc,
        lat: round(p.lat),
        lon: round(p.lon),
      };
      const twin = out.find((o) => fold(o.name) === fold(found.name) && o.countryCode === found.countryCode && (o.region === found.region || o.region.endsWith(`, ${found.region}`)));
      if (twin) {
        const same = roughKm(p, twin.lat, twin.lon) < SAME_TOWN_KM;
        // Bodega Bay is a town on a bay of the name: the town is meant, never a point out on the water. But Denali is the
        // mountain, not a spot on the map by that name 180 km away where nobody lives. The Census's towns always are: the
        // lake called Mormon Lake is 370 km from the town in Arizona.
        if (town(place) && !town(twin.place) && (kind[place] === KIND.place || weight[place]! >= TOWN)) {
          out[out.indexOf(twin)] = found;
          continue;
        }
        const county = head.counties[list.county(place)];
        const theirs = head.counties[list.county(twin.place)];
        // The same town from two lists, or another of the name in the state: then the counties say which is which.
        // The Census's town comes before a hamlet or quarter that isn't far bigger.
        const first = town(twin.place) && kind[place] === KIND.place && kind[twin.place] !== KIND.place && weight[twin.place]! - weight[place]! < NOT_FAR_BIGGER;
        if (same || !county || !town(place)) {
          if (same && first) out[out.indexOf(twin)] = { ...found, region: twin.region, beside: twin.beside };
          continue;
        }
        if (theirs && twin.region === r.name) twin.region = `${theirs}, ${r.name}`;
        found.region = `${county}, ${r.name}`;
        // Two in one county, as Fairview twice in Washington County, Maryland: the next town says which is which.
        const alike = out.filter((o) => fold(o.name) === fold(found.name) && o.region === found.region);
        if (alike.some((o) => roughKm(p, o.lat, o.lon) < SAME_TOWN_KM)) continue;
        if (alike.length) for (const o of [...alike, found]) o.beside ??= townBeside(o);
        if (first) {
          out.splice(out.indexOf(twin), 0, found);
          if (out.length >= limit) break;
          continue;
        }
      }
      out.push(found);
      if (out.length >= limit) break;
    }
    return out.map(({ id, name, region, country, countryCode, lat, lon, beside }) => ({ id, name, region, country, countryCode, lat, lon, ...(beside && { beside }) }));
  }

  /** The nearest town of another name, a hamlet only when it is a good deal nearer. */
  function townBeside(of: FoundPlace): string | undefined {
    let least = Infinity;
    let name: string | undefined;
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) {
        const c = cellOf(of.lat + y, of.lon + x);
        for (let i = cells[c]!; i < cells[c + 1]!; i++) {
          if (kind[i] !== KIND.place || weight[i]! < TOWN) continue;
          const q = inCell(c, list.lat(i), list.lon(i));
          const far = roughKm(of, q.lat, q.lon) * (weight[i]! < 90 ? 1.5 : 1);
          if (far < least && fold(nameOf(i)) !== fold(of.name)) {
            least = far;
            name = nameOf(i);
          }
        }
      }
    return name;
  }

  function zipAt(i: number): FoundPlace {
    const p = inCell(list.zipCell(i), list.zipLat(i), list.zipLon(i));
    return { id: `zip-${list.zip[i]}`, name: nameOf(list.zipName(i)), region: head.regions[list.zipRegion(i)]!.name, country: "United States", countryCode: "US", lat: round(p.lat), lon: round(p.lon) };
  }
  function firstZip(code: number): number {
    let lo = 0;
    let hi = list.zip.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (list.zip[mid]! < code) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function zips(code: number, most: number): FoundPlace[] {
    const i = firstZip(code);
    return list.zip[i] === code ? Array.from({ length: most }, () => zipAt(i)) : [];
  }
  /** "7306": the towns of the ZIP codes that begin so. */
  function begunZips(typed: string, limit: number, near?: LatLon | null): FoundPlace[] {
    const span = 10 ** (5 - typed.length);
    const out: FoundPlace[] = [];
    for (let i = firstZip(Number(typed) * span); i < list.zip.length && list.zip[i]! < (Number(typed) + 1) * span; i++) {
      const z = zipAt(i);
      if (!out.some((o) => o.name === z.name)) out.push(z);
    }
    if (near) out.sort((a, b) => roughKm(near, a.lat, a.lon) - roughKm(near, b.lat, b.lon));
    return out.slice(0, limit);
  }
}

const round = (v: number) => Math.round(v * 1e4) / 1e4;

/** How many slips apart two short words are (0, 1 or "more": 2). */
function slips(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return 1;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2) ? 1 : 2;
}
