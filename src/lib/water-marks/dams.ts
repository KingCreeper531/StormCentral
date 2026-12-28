import type { WeatherAlert } from "../api/types";
import { type BBox, distanceToGeometryKm, haversineKm } from "../geo";
import type { Translator } from "../i18n/core";
import { inBox } from "./crossings";
import { DAMS_FILE } from "./dams-file";
import { isTest } from "../opening";
import { listOnce } from "./list";

/** A dam whose failure would likely cost lives (scripts/make-dams.py). That says nothing about how the dam is. */
export interface Dam {
  lon: number;
  lat: number;
  name: string;
  /** What else it is called. */
  also: string[];
  river: string;
  /** On a small stream that runs into `river`. */
  near: boolean;
}

export const DAMS_ZOOM = 8;

type Row = [lon: number, lat: number, name: string, river: string, also?: string];
/** 330 KB on the line: only asked for while a warning in view speaks of a dam. */
export const loadDams = listOnce<Row, Dam>(DAMS_FILE, ([lon, lat, name, river, also]) => ({ lon, lat, name, also: also?.split("; ") ?? [], river: river.replace("~", ""), near: river.startsWith("~") }));

const DAM = /\b(dams?|levees?|lev(y|ies)|dikes?|dykes?|represas?|presas?|diques?)\b/i;
/** What else holds water back. Said of these only where it breaks or is let out: most lakes and ponds in a warning are places. */
const HELD = "ponds?|canals?|reservoirs?|lakes?|berms?|embankments?|flood ?walls?|flood protection|lagoons?|estanques?|embalses?";
const LETS_GO = "failure of|fail(?:ed|ing|ure)?|breach(?:e[sd]|ing)?|breech(?:e[sd]|ing)?|burst|broken?|g(?:iven|iving|ave|ive) way|collaps(?:ed|ing)|falla(?:do|ndo)|fallo|colaps(?:ado|ando|o)";
const OTHER = new RegExp(`\\b(?:${HELD})\\b(?! (?:road|rd|street|bridge)\\b).{0,40}\\b(?:${LETS_GO})\\b|\\b(?:${LETS_GO})\\b.{0,40}\\b(?:${HELD})\\b|\\breleas(?:e[sd]?|ing)\\b.{0,60}\\breservoir\\b|\\breservoir (?:water )?releases?\\b|\\breservoir\\b.{0,80}\\bspillway\\b|\\bspillway\\b.{0,60}\\breservoir\\b`, "i");
/** Dams nobody built, roads named after one, and failures of something else. */
const NOT_THESE = /\b(debris|ice|log|logs)([ -]jam)?[ -]dams?\b|\bbeaver[ -]dams\b|\b(an?|the old|small|large) beaver[ -]dam\b|\bbeaver dam,? (arizona|az|kentucky|ky|wisconsin|wi)\b|\bdams? (road|rd|street|avenue|ave|lane|drive|wash|creek|watershed)\b|\b(power|road|technological|technical|equipment|mechanical|electrical|pump) failures?\b|\bnormal releases?\b|\bmonitor(s|ed|ing)? the dam and (the )?spillway\b/gi;
/** Spanish without its accents (`bare`). */
const TROUBLE =
  /\b(fail(s|ed|ure|ures|ing)?|(breach|breech)(e[sd]|ing)?|releas(e[sd]?|ing)|over[- ]?top(s|ped|ping)?|topp(ed|ing)|top(s)? (of )?(the|a) (dam|levee|levy|dike)|spillways?|collaps(e[sd]?|ing)|compromised|seep(s|ed|age|ing)?|leak(s|ed|ing|age)?|sink ?holes?|crack(s|ed|ing)?|unstable|undermin(e[sd]?|ing)|hole in|(can|could|will|may|might)( ?not|n't) hold|no longer (holding|intact|stable|safe)|erod(e[sd]?|ing)|burst|break(s|ing)?|broken?|weaken(s|ed|ing)?|discharg(e[sd]?|ing)|in (imminent |immediate |serious |grave )?danger|high flows?|increas(ed|ing) (the )?((out|water )?flows?)|(dam|levee) emergency|class (1|2|one|two) emergency|deteriorat(e|ed|ing)|(due to|because of) conditions|activated|flood(ing|s)? from (the|a)|coming out of|emergency for .{0,80}(below|downstream of)|(flow(s|ed|ing)?|pour(s|ed|ing)?|spill(s|ed|ing)?|going|water) over|g(i|a)v(e|es|en|ing) way|wash(ed|ing)? out|(flood)?gates? (at|of|on) .{0,80}(open(ed|ing)?|release)|open(ed|ing|s)? .{0,40}(flood)?gates?|(flood)?gates? (is|are|was|were|have|has)( been| being| to be)? open(ed)?|(flood)?gates? will be open(ed)?|fall(a|ar|ado|ando|o)|romp(e|er|iendo|io)|roto|rota|colaps(a|ar|ado|ando|o)|desbord(a|ar|ado|ando|o|e)|descargas?|compuertas? .{0,40}abiert(a|o)s?|abiert(a|o)s? .{0,20}compuertas?)\b/i;
/** A sentence after one with a dam in it, about the same: "Emergency declared at Lake Wilson Dam. Failure is imminent." */
const GOES_ON = /^(a |the |this |its? )?(potential |possible |imminent )?(failure|breach|collapse|structure|embankment|gates|(is|has|could|may|will|was) )/i;
/** All-clears, and what is only supposed. "No longer" alone isn't one: "is no longer holding". */
const ALL_CLEAR =
  /\bno longer (expected|likely|anticipated|imminent|threatened|(a|an|in|at)( \w+)? (threat|danger|risk|concern)|in danger|at risk|failing|releasing|leaking|flowing|spilling|over-?topping)\b|\bnot? (an? )?(immediate |imminent |current |known )*(threat|danger|risk|concern|sign|indication|report)|\b(is|are|was|were|has|have|will|does|did)(n't| not)( been| be)?( currently)? (in (imminent |immediate )?danger|expected|related|fail|failed|failing|breach|breached|threatened|a threat)|\b(remains?|reported as|is|are) (intact|stable|safe)\b|\bhappened to be\b|\bif (the|this) .{0,40}\b(were|was) to\b|\b(releases?|threat|risk|danger|warning)( \w+){0,6} (has|have) (now )?(stopped|ended|ceased|passed|been (cancell?ed|lifted))\b|\bno (esta|estan|ha|han)( \w+)? (fall|romp|roto|colaps|desbord)|\bno hay (peligro|riesgo|amenaza|indicios)\b/i;
/** Said to be happening, whatever else the same words deny: "is failing, and is no longer a threat to... only". */
const CERTAIN = /\b((has|have) failed|(is|are) failing|(failure|breach|collapse) is imminent)\b/i;
/** Not trouble at all, however it goes on. */
const UNTRUE = /\b(false|unfounded)\b/i;
/** What is said of one dam doesn't clear the other: "...only to Edenville Dam; Sanford Dam is failing too." */
const troubled = (words: string, how: RegExp) => !UNTRUE.test(words) && words.split(/;|, and /).some((part) => how.test(part) && (CERTAIN.test(part) || !ALL_CLEAR.test(part)));
/** People sent away from below one; not from a fire beside it. */
const LEAVE = /\bevacuat(e[sd]?|ions?|ing)\b/i;
const NO_WATER = /\b(wild ?fires?|(forest|brush|grass) fires?|hazardous materials?|chemicals?|gas leak)\b/i;
const bare = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'");
/** Lines that stand under every warning of an office. */
const STANDING = /for more information|people are encouraged to|encouraged to visit|https?:|www\./i;
/** What a gauge's text says of a level of water, whatever is happening now. */
const AT_A_LEVEL = /^\W*(impacts?\W+)?(at|above|below|near) [\d.]+ (feet|ft)\b/i;

/** `sentence`: the warning's own words. `about`: all of those that speak of a dam in trouble. */
export interface DamTalk {
  sentence: string;
  about: string;
  /** Only of a pond, a canal or the like: no word of a dam or levee. */
  other: boolean;
}
const LONGEST = 260;
/** "Flash Flood Warning for... A Dam Break on the Pigeon River below Walters Dam in... Western Cocke County" */
const HEADING = /^\W*(flash )?flood warning for\.\.\.\s*/i;

/**
 * Where a warning speaks of a dam or levee in trouble, or of water let out of one. Most that have the word only name a
 * place by it ("including Holyoke Dam", "Pequannock River Below Macopin Dam"). The weather service tags dam failures, but
 * its alerts come without that tag, so it's read from the words. One line too many costs less than one too few.
 */
export function damTalk(text: string): DamTalk | null {
  if (isTest({ event: "", headline: "", description: text })) return null;
  const found: string[] = [];
  let other = true;
  const wet = !NO_WATER.test(text);
  for (const paragraph of text.split(/\n\s*\n|\n(?=\s*[*-] )|\n(?=(?:HAZARD|SOURCE|IMPACTS?)\.\.\.)/)) {
    const line = paragraph.replace(/\s+/g, " ").trim();
    if (AT_A_LEVEL.test(line)) continue;
    let dam = false;
    for (const s of line.split(/(?<=[^.][.!?])(?<!\bU\. ?S\.)\s+(?=[A-Z*¡"])/)) {
      // Beaver Dam holds back the White River in Arkansas; "a beaver dam" is none, and small letters say so too.
      const words = bare(s).replace(NOT_THESE, " ").replace(/\bbeaver dam\b/g, " ");
      const here = DAM.test(words);
      const ofDam = (here || (dam && GOES_ON.test(words))) && (troubled(words, TROUBLE) || (wet && troubled(words, LEAVE)));
      if ((ofDam || troubled(words, OTHER)) && !STANDING.test(words)) found.push(s);
      if (ofDam) other = false;
      dam = here;
    }
  }
  if (!found.length) return null;
  // The headline runs in capitals; a sentence of the text says the same and more.
  const full = found.filter((s) => /[a-z]{3}/.test(s) && s.split(" ").length > 5);
  const best = full.find((s) => /^\W*At \d/.test(s)) ?? full.find((s) => !HEADING.test(s)) ?? full[0] ?? found[0]!;
  const plainly = best
    .replace(/^[*\-\s.]+/, "")
    .replace(HEADING, "")
    .replace(/ in\.\.\. .*$/, "")
    .replace(/^[\s.]+|[\s.]+$/g, "");
  // "HAZARD...", but not where the heading is what speaks of the dam and only places follow.
  const short = plainly.replace(/^[A-Z][A-Z /]+\.{3,}\s*/, "");
  const sentence = (TROUBLE.test(bare(short)) || OTHER.test(bare(short))) ? short : plainly;
  return { sentence: sentence.length > LONGEST ? `${sentence.slice(0, LONGEST).replace(/\s+\S*$/, "")}…` : `${sentence}.`, about: found.join("\n"), other };
}

/** So far around a warning's outline a dam it names is looked for: the outline is where the water goes, not where it comes from. */
const AROUND_KM = 30;
const plain = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
/** What a dam is called by in a text, without "dam" and what else every other one has. */
const called = (name: string) => plain(name).replace(/( (dam|reservoir|lake|pond|dike))+$/, "");
/** Names that are only words: "the upper dam" isn't the one called "Upper". */
const ONLY_WORDS = /^((the|upper|lower|middle|north|south|east|west|main|big|little|old|new|flood|control|detention|storage|water|supply|city|county|town|farm|pond|lake|river|creek|earthen|private|local|multiple|several|no|site|number|structure|\d+)( |$))+$/;
/** What may stand before a dam's name. Any other word belongs to the name: "Little Cypress Lake Dam" isn't "Cypress Lake Dam". */
const BEFORE = new Set("the a at of to from for near below above behind over by in on and or with around downstream upstream along that this is through past out reported including operators failure breach".split(" "));

/** What may follow a name that stands without "Dam". Any other word belongs to it: "failure of Lake Lure Road". */
const AFTER = /^( (is|was|has|have|had|will|would|could|may|on|in|near|at|for|due|and|or|causing|caused|remains|continues|this|by|of|which|that|from|along|located|upstream|downstream|above|below|north|south|east|west|southeast|southwest|northeast|northwest|\.)( |$)| *$)/;
/** Whether the text speaks of the failure of what a dam is called: "FAILURE OF LAKE LURE ON THE BROAD RIVER". The whole name, "Lake" too: "Lure" alone says nothing. */
function failsAs(names: readonly string[], words: string): boolean {
  return names.some((n) => {
    const name = plain(n).replace(/ dam$/, "");
    if (name.length < 4 || ONLY_WORDS.test(name)) return false;
    return ["of", "of the", "at", "on"].some((how) => ["failure", "breach", "collapse"].some((what) => {
      const said = ` ${what} ${how} ${name}`;
      const at = words.indexOf(said);
      return at >= 0 && AFTER.test(words.slice(at + said.length));
    }));
  });
}

/** Whether the text has one of these names, followed by "Dam". */
function isNamed(names: readonly string[], words: string): boolean {
  return names.some((n) => {
    const name = called(n);
    if (name.length < 4 || ONLY_WORDS.test(name)) return false;
    for (let at = words.indexOf(` ${name} `); at >= 0; at = words.indexOf(` ${name} `, at + 1)) {
      if (!/^( (lake|reservoir|pond))?( hydro\w*)? dams?\b|^ and( \w+){1,4} dams\b/.test(words.slice(at + name.length + 1))) continue;
      const before = words.slice(0, at).trim().split(" ").pop()!;
      if (!before || before === "." || BEFORE.has(before) || (before === "lake" && words.includes(` lake ${name} `))) return true;
    }
    return false;
  });
}

export interface DamWarning {
  geometry: WeatherAlert["geometry"];
  text: string;
}

/**
 * The dams to mark: only those a warning names as in trouble. They are looked for around the whole warning, and only then
 * cut to the view: with the named one out of the picture no other may stand in for it.
 */
export function damsToMark(all: readonly Dam[], warnings: readonly DamWarning[], view: BBox): Dam[] {
  const out = new Set<Dam>();
  for (const { geometry, text } of warnings) {
    const talk = damTalk(text);
    if (!geometry || !talk) continue;
    // A full stop ends a name too.
    const words = ` ${talk.about.replace(/([.!?,;:])\s/g, " . ").split(" . ").map(plain).join(" . ")} `;
    const near = (d: Dam) => ({ d, km: distanceToGeometryKm(geometry, d) });
    const named = all.filter((d) => isNamed([d.name], words)).map(near);
    // Another name is often that of the main dam, on each of its side dikes.
    const also = all.filter((d) => d.also.length && !isNamed([d.name], words) && isNamed(d.also, words)).map(near).filter(({ d }) => !named.some((o) => haversineKm(o.d, d) < AROUND_KM));
    // Without the word "Dam" only where one alone can be meant.
    const as = named.length || also.length ? [] : all.filter((d) => failsAs([d.name, ...d.also], words)).map(near).filter(({ km }) => km <= AROUND_KM);
    if (as.length === 1) out.add(as[0]!.d);
    // Of several with one name, the nearest.
    for (const { d, km } of [...named, ...also]) if (km <= AROUND_KM && !named.some((o) => o.km < km && called(o.d.name) === called(d.name))) out.add(d);
  }
  return [...out].filter((d) => inBox(d, view));
}

/** "Stewart Mountain Dam on the Salt River", as far as the list has the river. */
export function damName(d: Dam, t: Translator): string {
  const name = /\b(dam|dike|embankment|levee|weir)\b|reservoir|lake|pond|basin/i.test(d.name) ? d.name : t("{name} (dam)", { name: d.name });
  return !d.river ? name : d.near ? t("{name}, near {river}", { name, river: d.river }) : t("{name}, on {river}", { name, river: d.river });
}
