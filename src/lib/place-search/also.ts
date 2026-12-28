import type { LatLon } from "../geo";
import type { Region } from "./format";
import type { FoundPlace } from "./search";
import { fold, spellOut } from "./text";

/**
 * Rivers and well-known sights, which the big list (search.ts) lacks: data/also.br, made by
 * scripts/place-search/build-also.ts. Small enough to look through from end to end, so it is kept as it lies in the
 * file, with only the names it is found by beside it.
 */
export interface AlsoFile {
  made: string;
  /** A river a line: its name, then its places as "at Little Falls|NJ|40.885|-74.226", with tabs between. */
  rivers: string;
  /** A sight a line: name, state, position, 1 for one written down by hand, other names with ";" between. */
  sights: string;
}

/** Something found, and whether it is by its whole name. */
export interface Also {
  place: FoundPlace;
  whole: boolean;
  river: boolean;
  /** By hand, as it is what people mean by that name. */
  meant: boolean;
}

/** So many places on a river are shown, the nearest first; the last are in other states, for a river may cross ten. */
const PLACES = 4;
const NEAREST = 2;
const SIGHTS = 3;
/** Asked for in a flood: "passaic river level". */
const ABOUT = /(?: water)? (?:levels?|flood(?:ing|s|ed)?|flood stage|stage|height|gauges?|gages?|forecast|conditions)$/;
const RUNS = /^(?:river|rivers|creek|fork|bayou|run|brook|stream|canal|branch|slough|wash)$/;

const flatKm = (a: LatLon, b: LatLon) => 111.2 * Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));

/** Whether two names are one slip apart: a letter wrong, missing, too many, or two swapped. */
function oneSlip(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function alsoSearch(file: AlsoFile, regions: readonly Region[]) {
  const key = (name: string) => spellOut(fold(name));
  const lines = file.rivers.split("\n");
  const rivers = lines.map((l) => key(l.slice(0, l.indexOf("\t"))));
  const sights = file.sights.split("\n");
  const names = sights.map((l) => {
    const [name, , , , , others] = l.split("|") as string[];
    return [name!, ...others!.split(";").filter(Boolean)].map(key);
  });
  const states = new Map(regions.filter((r) => r.cc === "US" && r.short).map((r) => [r.short, r]));
  const found = (id: string, name: string, state: string, lat: string, lon: string): FoundPlace => ({ id, name, region: states.get(state)?.name ?? state, country: "United States", countryCode: "US", lat: Number(lat), lon: Number(lon) });
  /** "nj", "new jersey" and what begins like it. */
  const inState = (state: string, words: string) => words === state.toLowerCase() || (words.length > 2 && fold(states.get(state)?.name ?? "").startsWith(words));

  /** The river's places that fit what is typed behind its name: a town on it, a state, or both. */
  function on(line: string, rest: string, near: LatLon | null): FoundPlace[] {
    const [river, ...points] = line.split("\t") as [string, ...string[]];
    const wanted = rest.replace(/^(?:at|near|in|by|above|below) /, "");
    const fits = points
      .map((p) => p.split("|") as [where: string, state: string, lat: string, lon: string])
      .filter(([where, state]) => {
        if (!wanted || inState(state, wanted)) return true;
        const town = key(where).replace(/^(?:at|near|above|below) /, "");
        return (wanted.length > 2 && town.startsWith(wanted)) || (wanted.startsWith(`${town} `) && inState(state, wanted.slice(town.length + 1)));
      })
      .map(([where, state, lat, lon]) => found(`river-${key(river)}-${key(where)}-${state}`.replaceAll(" ", "-"), `${river} ${where}`, state, lat, lon));
    // Of three gauges at Boonton the one called only that.
    const plain = fits.filter((f) => !fits.some((o) => f.name.startsWith(`${o.name} `) && o.region === f.region));
    if (near) plain.sort((a, b) => flatKm(near, a) - flatKm(near, b));
    const first = plain.slice(0, wanted ? PLACES : NEAREST);
    for (const f of plain) if (first.length < PLACES && !first.some((o) => o.region === f.region)) first.push(f);
    for (const f of plain) if (first.length < PLACES && !first.includes(f)) first.push(f);
    return first;
  }

  function riversFor(typed: string, near: LatLon | null): Also[] {
    // "rio passaic": in Spanish the word stands in front.
    const spanish = /^rio (.+)$/.exec(typed)?.[1];
    for (const words of [typed, ...(spanish ? [`${spanish} river`] : [])]) {
      let best = -1;
      for (let i = 0; i < rivers.length; i++) if ((words === rivers[i] || words.startsWith(`${rivers[i]} `)) && (best < 0 || rivers[i]!.length > rivers[best]!.length)) best = i;
      if (best >= 0) {
        const all = rivers.flatMap((r, i) => (r === rivers[best] ? [lines[i]!] : [])).flatMap((l) => on(l, words.slice(rivers[best]!.length + 1), near));
        if (all.length) return all.slice(0, PLACES).map((place) => ({ place, whole: true, river: true, meant: false }));
      }
      // "passaic riv": not at "passaic", which is a town.
      const begun = rivers.flatMap((r, i) => (r.startsWith(words) && words.length > r.lastIndexOf(" ") + 1 && words.length > 4 ? [i] : [])).sort((a, b) => rivers[a]!.length - rivers[b]!.length);
      if (begun.length) return on(lines[begun[0]!]!, "", near).map((place) => ({ place, whole: false, river: true, meant: false }));
      if (words === typed && words.length > 7 && RUNS.test(words.slice(words.lastIndexOf(" ") + 1))) {
        const slip = rivers.findIndex((r) => oneSlip(words, r));
        if (slip >= 0) return on(lines[slip]!, "", near).map((place) => ({ place, whole: true, river: true, meant: false }));
      }
    }
    return [];
  }

  function sightsFor(typed: string, near: LatLon | null): Also[] {
    if (typed.length < 3) return [];
    const out: (Also & { rank: number })[] = [];
    for (let i = 0; i < sights.length; i++) {
      const byHand = sights[i]!.split("|")[4] === "1";
      let rank = 0;
      for (const n of names[i]!) {
        if (n === typed) rank = 3;
        else if (typed.startsWith(`${n} `) && inState(sights[i]!.split("|")[1]!, typed.slice(n.length + 1))) rank = Math.max(rank, 2);
        else if (typed.length > 4 && (byHand || typed.length * 2 > n.length) && n.startsWith(typed)) rank = Math.max(rank, 1);
      }
      if (!rank) continue;
      const [name, state, lat, lon, hand] = sights[i]!.split("|") as [string, string, string, string, string];
      out.push({ place: found(`sight-${key(name)}-${state}`.replaceAll(" ", "-"), name, state, lat, lon), whole: rank > 1, river: false, meant: hand === "1", rank });
    }
    const far = (a: Also) => (near ? flatKm(near, a.place) : 0);
    return out.sort((a, b) => b.rank - a.rank || Number(b.meant) - Number(a.meant) || far(a) - far(b)).slice(0, SIGHTS).map(({ place, whole, river, meant }) => ({ place, whole, river, meant }));
  }

  return (query: string, near: LatLon | null): Also[] => {
    const typed = spellOut(fold(query.slice(0, 80)), false);
    if (typed.length < 3 || /^\d/.test(typed)) return [];
    const river = riversFor(typed, near);
    const known = river.length ? river : riversFor(typed.replace(ABOUT, ""), near);
    return known.length ? known : sightsFor(typed, near);
  };
}

/** A town of 2,000 people: "Hood River" is one, but "Red River" more than the village in New Mexico. */
const TOWN = 100;
/** Two entries of a name this near each other are one place. */
const TWIN_KM = 8;
/** Unless it's in another part of the country and the river next door. */
const FAR_KM = 800;
const NEXT_KM = 150;
const ABROAD_KM = 500;

/**
 * Both lists in one. What is found by its whole name comes first, behind a town of exactly that name; what only begins
 * like the typing comes behind everything the big list has that does. `weighs`: how much the biggest town of a name does.
 */
export function joined(own: FoundPlace[], second: Also[], query: string, weighs: (name: string) => number, near: LatLon | null, limit = 8): FoundPlace[] {
  const typed = spellOut(fold(query));
  // With its state behind it, too: "green river wy".
  const same = (p: FoundPlace) => {
    const name = spellOut(fold(p.name));
    return name === typed || (typed.startsWith(`${name} `) && typed.length - name.length < 16 && !/ (?:at|near|in|by|above|below) /.test(typed));
  };
  const town = own[0] && same(own[0]) ? weighs(own[0].name) : 0;
  /** In both lists: the big one's, whose towns are checked to lie where people live (build.ts). */
  const twin = (a: Also) => own.find((p) => fold(p.name) === fold(a.place.name) && p.countryCode === a.place.countryCode && flatKm(a.place, p) < TWIN_KM);
  const also = second.flatMap((a) => (twin(a) ? (a.whole && a.meant ? [{ ...a, place: twin(a)! }] : []) : [a]));
  if (!also.length) return own;
  const rest = own.filter((p) => !also.some((a) => a.place.id === p.id));
  const first = rest[0];
  const nextDoor = !!near && !!first && flatKm(near, first) > FAR_KM && flatKm(near, also[0]!.place) < NEXT_KM;
  // Somebody around West Point in Mississippi means their town, and in Ontario St. Thomas there.
  const theirs = !!near && !!first && flatKm(near, first) < (first.countryCode === "US" ? NEXT_KM : ABROAD_KM);
  let at = 0;
  // "hope ar" is on its way to Hope in Arkansas, not only to Hope Arch.
  const begins = (name: string) => name.startsWith(typed) || typed.startsWith(`${name} `);
  if (!also[0]!.whole) while (at < 3 && rest[at] && begins(spellOut(fold(rest[at]!.name)))) at++;
  // With its state typed, or for people who live there, a village is meant as well.
  else if (first && same(first) && town > 0 && (theirs || spellOut(fold(first.name)) !== typed || (town >= TOWN && !also[0]!.meant && !nextDoor))) at = 1;
  return [...rest.slice(0, at), ...also.map((a) => a.place), ...rest.slice(at)].slice(0, limit);
}
