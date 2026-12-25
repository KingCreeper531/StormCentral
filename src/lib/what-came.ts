/**
 * What came of a warning that's over: the storm reports from inside it, counted, and put into two or three sentences.
 * It never judges the warning. What counts: a report inside the outline the warning began with, or up to EDGE_KM outside
 * (reports are given to about a kilometer), from its start to its end. Tornadoes up to BESIDE_MIN before or after are told apart.
 */
import type { StormReport } from "./feeds/storm-reports";
import { reportMagnitude } from "./feeds/report-words";
import { distanceToGeometryKm, type PolygonalGeometry } from "./geo";
import type { Translator } from "./i18n/core";
import type { CameKind } from "./what-came-key";

export const EDGE_KM = 1;
export const BESIDE_MIN = 15;
/** How far outside (km) and how long before (min) a strong tornado may have begun and still be said to have maybe come through. Farther off, the note under the sentences says it for all. */
export const PASSING_KM = 15;
export const PASSING_MIN = 45;
const MIN = 60_000;
const HOUR = 60 * MIN;
/** Most reports are in after a day. Until then what's there is "so far". */
export const SO_FAR_MS = 24 * HOUR;
/** Floods are often reported much later. */
const FLOODS_LATE_MS = 7 * 24 * HOUR;

/** A tornado reported shortly before the warning or after its end. */
export interface Beside {
  /** Minutes from the start back, or from the end on. */
  minutes: number;
  /** Another tornado warning held that spot then: nobody was without one. */
  warned: boolean;
  /** Its report has an EF3 or more, or deaths, and how many it says died. */
  strong: boolean;
  deaths: number;
}

export interface WhatCame {
  kind: CameKind;
  issued: string;
  ended: string;
  tornadoes: number;
  /** From the tornado reports' own words: the strongest rating, and the longest path in km. */
  rating: { ef: number; atLeast: boolean } | null;
  pathKm: number | null;
  /** The most people a single report says died: at least so many did. */
  deaths: number;
  /** Reports speak of deaths, but none with the Weather Service's own mark and number. */
  spokenDeaths: boolean;
  /** A strong or deadly tornado began close by, up to PASSING_MIN before or during the warning, and isn't `before` itself: told twice it would be two tornadoes. Its one report often stands where it began, so nothing inside says it came through. */
  passing: { deaths: number } | null;
  /** The National Weather Service's own page about that day, for a few of the worst. */
  page: string | null;
  waterspouts: number;
  funnels: number;
  /** Largest in mm; null when the reports had no size. */
  hail: { n: number; mm: number | null };
  /** Thunderstorm gusts, strongest in m/s. */
  wind: { n: number; ms: number | null };
  damage: number;
  floods: number;
  /** Reports of anything else, such as heavy rain. */
  others: number;
  /** Minutes from a tornado warning to the first tornado report in it. */
  firstTornado: number | null;
  before: Beside | null;
  after: Beside | null;
}

/**
 * What a tornado report's remark says of it, "PRELIMINARY DAMAGE RATING OF AT LEAST EF4 ... PATH LENGTH OF 20 MILES". Only what's
 * plain: two different ratings or lengths may be two tornadoes', and then neither is taken.
 */
export function tornadoWords(remark: string | null): { ef: number | null; atLeast: boolean; pathMi: number | null } {
  const text = remark ?? "";
  const ratings = [...text.matchAll(/\b(?:((?:at least|minimum of|upwards of|(?<!\b(?:not?|nothing) )(?:greater|higher|stronger|more) than) (?:an? )?)|((?:below|(?:greater|higher|lower|stronger|weaker|less|more) than) (?:an? )?))?EF ?-? ?([0-5])\b(?: ?(?:-|to|or) ?([0-5])\b)?(\+| or (?:greater|higher|stronger|more)\b| damage or (?:greater|higher)\b)?/gi)];
  // "Below EF0" is no rating, and like two different ones ("EF1 to EF2", "EF2-3") it leaves none. "At least", "greater than" and "EF3 or higher" leave room above.
  const efs = new Set(ratings.flatMap((m) => (m[2] ? [NaN] : m[4] ? [Number(m[3]), Number(m[4])] : [Number(m[3])])));
  const [ef] = efs;
  // One line for many tornadoes says nothing of a single one's path.
  const many = /\b(multiple|several|numerous)\b[^.]*\btornado(?:e?s)\b/i.test(text);
  const lengths = new Set<number>();
  for (const m of text.matchAll(/\bpath length(?:\s|\/statute\/|:|=|of|was|is|around|about|approximately|estimated|near|at)*(\d+(?:\.\d+)?|\.\d+)[\s-]*mi(?:les?)?\b/gi)) lengths.add(Number(m[1]));
  for (const m of text.matchAll(/(^|[^\d./])(\d+(?:\.\d+)?|\.\d+)[\s-]*miles?[\s-]*(?:long[\s-]*)?(?:damage )?(?:path|track)\b(?! width)/gi)) {
    // "1.5 TO 2 MILE PATH", "2-3 MILE PATH": a range is no length. It counts as a second one, so none is taken.
    lengths.add(/(?:\d\s*(?:to|or)\s*|\d\s*-\s*)$/i.test(text.slice(0, m.index + m[1]!.length)) ? NaN : Number(m[2]));
  }
  if (many) lengths.clear();
  const [pathMi] = lengths;
  return { ef: efs.size === 1 && ef! >= 0 ? ef! : null, atLeast: ratings.some((m) => !!m[1] || !!m[5]), pathMi: lengths.size === 1 && pathMi! > 0 && pathMi! <= 300 ? pathMi! : null };
}

/** The Weather Service marks deaths in a remark: "*** 9 FATAL_ 100 INJ ***", at its front or after "Corrects time of ...". */
export const deathsIn = (remark: string | null): number => Math.max(0, ...[...(remark ?? "").matchAll(/\*\*\*\s*(\d{1,3})\s+FATAL/gi)].map((m) => Number(m[1])));

/** "3 FATALITIES", "ONE PERSON WAS KILLED", "TWO CHILDREN DROWNED", "FATALLY INJURING THE DRIVER" */
const DIED = new RegExp(
  "\\b(?:" +
    "(?:[1-9]\\d*|an?|one|two|three|four|five|six|seven|eight|nine|ten|several|multiple|numerous|many) (?:(?:reported|confirmed|known|indirect|storm-related|flood-related) )?(?:fatalit(?:y|ies)|deaths?)" +
    "|(?:fatalit(?:y|ies)|deaths?) (?:was |were |has been |have been |are )?(?:reported|confirmed|occurred)" +
    "|(?:person|people|man|men|woman|women|child|children|boy|girl|driver|passenger|resident|occupant|teenager|camper|motorist)s? (?:\\w+ ){0,2}(?:died|drowned|(?:(?:was|were) )?(?:\\w+ )?killed)" +
    "|(?:killed|killing) (?:\\w+ ){0,2}(?:person|people|man|men|woman|women|child|children|boy|girl|driver|passenger|resident|occupant|teenager|camper|motorist)s?" +
    "|fatally injur(?:ed|ing)" +
    ")\\b",
  "i",
);
/** Any of these in the same sentence, and it may be a denial, a guess, an animal or a valley. */
const NOT_SAID = /\b(?:no|not|none|nobody|without|zero|unknown|unconfirmed|undetermined|possibl[ey]|potential(?:ly)?|probabl[ey]|may|might|if any|near(?:ly)?|valley|cattle|cows?|calves|livestock|horses?|animals?|pets?|birds?|chickens?|turkeys?|dogs?|goats?|sheep|pigs?|hogs?|fish|deer)\b/i;

/**
 * Whether a report plainly says that people died, in whatever words. Never how many: "1 fatality" in six reports may be
 * one person or six. A death that's missed is in the final record; one that's made up would be a terrible thing to read.
 */
export function speaksOfDeaths(remark: string | null): boolean {
  if (deathsIn(remark) > 0) return true;
  // IEM writes a comma as "_".
  const sentences = (remark ?? "").replaceAll("_", ",").split(/[.;*]+/);
  // One sentence that denies a death counts for the whole report.
  if (sentences.some((s) => /\b(?:no|not|none|0|zero)\b/i.test(s) && /\b(?:fatalit(?:y|ies)|deaths?|died|killed)\b/i.test(s))) return false;
  return sentences.some((s) => DIED.test(s) && !NOT_SAID.test(s));
}

/** A tornado report's own rating: its number, which the office keeps up to date, else what its words say. */
export function ratingOf(r: Pick<StormReport, "magnitude" | "unit" | "remark">): { ef: number; atLeast: boolean } | null {
  const words = tornadoWords(r.remark);
  const n = r.unit === "F" && r.magnitude != null && Number.isInteger(r.magnitude) && r.magnitude >= 0 && r.magnitude <= 5 ? r.magnitude : null;
  if (n != null) return { ef: n, atLeast: words.ef === n && words.atLeast };
  return words.ef != null ? { ef: words.ef, atLeast: words.atLeast } : null;
}

type What = "tornado" | "waterspout" | "funnel" | "hail" | "wind" | "damage" | "flood" | "other";
/** By the NWS's own words: gusts and damage count from thunderstorms only, flooding not from the sea. */
export function whatOf({ kind, typeText }: Pick<StormReport, "kind" | "typeText">): What {
  if (kind === "tornado") return /WATER ?SPOUT/.test(typeText) ? "waterspout" : "tornado";
  if (kind === "funnel" && /FUNNEL/.test(typeText)) return "funnel";
  if (kind === "hail") return "hail";
  const thunder = /TSTM|THUNDERSTORM|DOWNBURST|MICROBURST/.test(typeText) && !/NON/.test(typeText);
  if (kind === "wind-damage" && thunder) return "damage";
  if (kind === "wind" && thunder) return "wind";
  if (kind === "flood" && /^(FLASH FLOOD|FLOOD|DEBRIS FLOW)/.test(typeText)) return "flood";
  return "other";
}

/** `warnedAt`: whether another tornado warning held a report's spot at its time. */
export function whatCame(
  warning: { kind: CameKind; issued: string; ended: string; outline: PolygonalGeometry },
  reports: readonly StormReport[],
  warnedAt: (r: StormReport) => boolean,
  page: string | null = null,
): WhatCame {
  const [from, to] = [Date.parse(warning.issued), Date.parse(warning.ended)];
  const near = reports.filter((r) => distanceToGeometryKm(warning.outline, r) <= EDGE_KM).map((r) => ({ r, at: Date.parse(r.time), what: whatOf(r) }));
  const inside = near.filter(({ at }) => at >= from && at <= to);
  const of = (what: What) => inside.filter((x) => x.what === what);
  const most = (what: What, kind: "length" | "speed") => {
    const sizes = of(what).flatMap(({ r }) => {
      const m = reportMagnitude(r);
      return m?.kind === kind ? [m.kind === "length" ? m.mm : (m as { ms: number }).ms] : [];
    });
    return sizes.length ? Math.max(...sizes) : null;
  };
  // When a tornado came is only said of tornado warnings: a thunderstorm or flood warning didn't announce one, and another may have.
  const timed = warning.kind === "TO";
  const isStrong = (r: StormReport) => deathsIn(r.remark) > 0 || (ratingOf(r)?.ef ?? 0) >= 3;
  // Of several, one that no other warning held says more, then a strong one.
  const beside = (minutes: (at: number) => number): (Beside & { r: StormReport }) | null =>
    (timed ? near : [])
      .filter((x) => x.what === "tornado")
      .map((x) => ({ r: x.r, minutes: Math.round(minutes(x.at) / MIN) }))
      .filter((x) => x.minutes > 0 && x.minutes <= BESIDE_MIN)
      .map((x) => ({ minutes: x.minutes, warned: warnedAt(x.r), strong: isStrong(x.r), deaths: deathsIn(x.r.remark), r: x.r }))
      .sort((a, b) => Number(a.warned) - Number(b.warned) || Number(b.strong) - Number(a.strong) || b.deaths - a.deaths || a.minutes - b.minutes)[0] ?? null;
  const tornadoes = of("tornado");
  const strongest = tornadoes.map((x) => ratingOf(x.r)).filter((w) => w != null).sort((a, b) => b.ef - a.ef || Number(b.atLeast) - Number(a.atLeast))[0];
  // The Weather Service marks the drowned of a rip current the same way: only what the warning was about.
  const ofStorms = inside.filter((x) => x.what !== "other");
  const deaths = Math.max(0, ...ofStorms.map((x) => deathsIn(x.r.remark)));
  const isInside = new Set(inside.map((x) => x.r.id));
  const before = beside((at) => from - at);
  const close = reports
    .filter((r) => {
      const at = Date.parse(r.time);
      return whatOf(r) === "tornado" && !isInside.has(r.id) && r.id !== before?.r.id && at >= from - PASSING_MIN * MIN && at <= to && isStrong(r) && distanceToGeometryKm(warning.outline, r) <= PASSING_KM;
    })
    .sort((a, b) => deathsIn(b.remark) - deathsIn(a.remark) || (ratingOf(b)?.ef ?? 0) - (ratingOf(a)?.ef ?? 0))[0];
  const passing = close && (!before?.strong || deathsIn(close.remark) > before.deaths) ? close : null;
  // An EF0 beside a tornado that killed people reads as if it had been that one. So no rating or path is given when the
  // report with the most dead has none of its own, or when a tornado told beside them was stronger, or deadly and unrated.
  const deadliest = [...tornadoes].sort((a, b) => deathsIn(b.r.remark) - deathsIn(a.r.remark))[0]?.r;
  const told = [passing, before?.strong ? before.r : null].filter((r) => r != null);
  const misleads = (!!deadliest && deathsIn(deadliest.remark) > 0 && !ratingOf(deadliest)) || told.some((r) => (ratingOf(r)?.ef ?? 9) > (strongest?.ef ?? -1));
  const longest = misleads ? 0 : Math.max(0, ...tornadoes.map((x) => tornadoWords(x.r.remark).pathMi ?? 0));
  const plain = (b: ReturnType<typeof beside>): Beside | null => b && { minutes: b.minutes, warned: b.warned, strong: b.strong, deaths: b.deaths };
  return {
    kind: warning.kind,
    issued: warning.issued,
    ended: warning.ended,
    tornadoes: tornadoes.length,
    rating: misleads ? null : (strongest ?? null),
    pathKm: longest ? longest * 1.609344 : null,
    deaths,
    spokenDeaths: !deaths && ofStorms.some((x) => speaksOfDeaths(x.r.remark)),
    passing: passing && { deaths: deathsIn(passing.remark) },
    page,
    waterspouts: of("waterspout").length,
    funnels: of("funnel").length,
    hail: { n: of("hail").length, mm: most("hail", "length") },
    wind: { n: of("wind").length, ms: most("wind", "speed") },
    damage: of("damage").length,
    floods: of("flood").length,
    others: of("other").length,
    firstTornado: timed && tornadoes.length ? Math.round((Math.min(...tornadoes.map((x) => x.at)) - from) / MIN) : null,
    before: plain(before),
    after: plain(beside((at) => at - to)),
  };
}

export interface Shown {
  /** Hail in mm, wind in m/s, as the person reads them. */
  hail: (mm: number) => string;
  wind: (ms: number) => string;
  distance: (km: number) => string;
}

/** What the reports say of the tornado, or of the strongest of several. */
function tornadoText({ tornadoes, rating, pathKm }: WhatCame, t: Translator, show: Shown): string | null {
  const ef = rating && (rating.atLeast ? t("at least EF{n}", { n: rating.ef }) : `EF${rating.ef}`);
  const path = pathKm != null ? show.distance(pathKm) : null;
  if (tornadoes === 1) return ef && path ? t("Its report rates it {rating}, with a path of {distance}.", { rating: ef, distance: path }) : ef ? t("Its report rates it {rating}.", { rating: ef }) : path ? t("Its report gives it a path of {distance}.", { distance: path }) : null;
  return ef && path ? t("The strongest rating in these reports is {rating}, the longest path {distance}.", { rating: ef, distance: path }) : ef ? t("The strongest rating in these reports is {rating}.", { rating: ef }) : path ? t("The longest path in these reports is {distance}.", { distance: path }) : null;
}

/** The sentences, in this order: what was reported, when the first tornado was, tornadoes just before or after, what may be missing. */
export function cameWords(c: WhatCame, t: Translator, show: Shown, now: number): string[] {
  const age = now - Date.parse(c.ended);
  const soFar = age < SO_FAR_MS;
  const things = [
    // "1 tornado" sounds small, and the reports don't say how bad it was.
    c.tornadoes && (c.tornadoes === 1 ? t("a tornado") : t("{n} tornado reports", { n: c.tornadoes })),
    c.waterspouts && t.plural(c.waterspouts, "{n} waterspout report", "{n} waterspout reports"),
    c.funnels && t.plural(c.funnels, "{n} funnel cloud report", "{n} funnel cloud reports"),
    c.hail.n && (c.hail.mm == null ? t("hail of unknown size") : t("hail up to {size}", { size: show.hail(c.hail.mm) })),
    c.wind.n && (c.wind.ms == null ? t("strong wind") : t("wind up to {speed}", { speed: show.wind(c.wind.ms) })),
    c.damage && t.plural(c.damage, "{n} report of wind damage", "{n} reports of wind damage"),
    c.floods && t.plural(c.floods, "{n} report of flooding", "{n} reports of flooding"),
  ].filter((x): x is string => !!x);
  const out: string[] = [];
  if (things.length) out.push(t(soFar ? "Inside it so far: {list}." : "Inside it: {list}.", { list: new Intl.ListFormat(t.locale).format(things) }));
  else {
    if (c.others) out.push(t(soFar ? "No tornado, hail, thunderstorm wind or flooding has been reported inside it so far." : "No tornado, hail, thunderstorm wind or flooding was reported inside it."));
    else out.push(t(soFar ? "There's no report from inside it so far." : "There's no report from inside it."));
  }
  const closeBy = Math.max(c.passing?.deaths ?? 0, c.before?.deaths ?? 0);
  // The dead inside are always told, also beside more by a tornado close by: it may have been another one. Then they come right after it.
  const dead = c.deaths
    ? closeBy > c.deaths
      ? t.plural(c.deaths, "Reports from inside this area name at least {n} person who died.", "Reports from inside this area name at least {n} people who died.")
      : t.plural(c.deaths, "Reports from inside it say that at least {n} person died.", "Reports from inside it say that at least {n} people died.")
    : c.spokenDeaths && t("Reports from inside it speak of people who died.");
  const deadFirst = closeBy <= c.deaths;
  if (dead && deadFirst) out.push(dead);
  // With the number of the dead it stands up here, not at the end.
  if (c.passing?.deaths)
    out.push(
      t.plural(
        c.passing.deaths,
        "A tornado reported near this area, before or during the warning, killed at least {n} person by its report. A report often names only where a tornado began, so it may have come through here too.",
        "A tornado reported near this area, before or during the warning, killed at least {n} people by its report. A report often names only where a tornado began, so it may have come through here too.",
      ),
    );
  const afterPassing = !deadFirst && (c.passing?.deaths ?? 0) > c.deaths;
  if (dead && afterPassing) out.push(dead);
  const tornado = tornadoText(c, t, show);
  if (tornado) out.push(tornado);
  // "The first came after" would be wrong beside one that came before.
  if (c.firstTornado != null && (!c.before || c.before.warned)) {
    out.push(c.firstTornado === 0 ? t("By the reports, the first tornado inside it came in the same minute as the warning.") : t.plural(c.firstTornado, "By the reports, the first tornado inside it came {n} minute after the warning.", "By the reports, the first tornado inside it came {n} minutes after the warning."));
  }
  if (c.before) {
    const { minutes, warned } = c.before;
    out.push(
      warned
        ? t.plural(minutes, "A tornado was reported {n} minute before it, when another tornado warning was in effect there.", "A tornado was reported {n} minutes before it, when another tornado warning was in effect there.")
        : t.plural(minutes, "A tornado was reported {n} minute before it.", "A tornado was reported {n} minutes before it."),
    );
  }
  // Joplin's second warning: the EF5 was reported at its edge two minutes before, and inside only an EF2.
  if (c.before?.strong)
    out.push(
      c.before.deaths
        ? t.plural(
            c.before.deaths,
            "By its report, that one killed at least {n} person. A report often names only where a tornado began, so it may have come through here too.",
            "By its report, that one killed at least {n} people. A report often names only where a tornado began, so it may have come through here too.",
          )
        : t("That one was strong. A report often names only where a tornado began, so it may have come through here too."),
    );
  if (dead && !deadFirst && !afterPassing) out.push(dead);
  if (c.after) {
    const { minutes, warned } = c.after;
    out.push(
      warned
        ? t.plural(minutes, "A tornado was reported {n} minute after its end, when another tornado warning was in effect there.", "A tornado was reported {n} minutes after its end, when another tornado warning was in effect there.")
        : t.plural(minutes, "A tornado was reported {n} minute after its end.", "A tornado was reported {n} minutes after its end."),
    );
  }
  if (c.passing && !c.passing.deaths) out.push(t("A strong tornado was reported near this area, before or during the warning. Such a report often names only where a tornado began, so it may have come through here too."));
  // On April 27, 2011 an EF5 crossed warned areas that have no report: it's filed where it touched down.
  const crossed = c.kind === "TO" && !c.tornadoes && !c.passing && !c.before?.strong;
  if (crossed) out.push(t("A long tornado is often reported only where it began, so one may have crossed this area without a report here."));
  if (soFar) out.push(t("Reports often come in hours later."));
  else if (!things.length && c.kind !== "TO" && !c.passing) out.push(t("That doesn't mean nothing happened: at night, where few people live, or where power and phones are out, much is never reported."));
  if (c.kind === "FF" && c.floods && !c.deaths && !c.spokenDeaths && !closeBy) out.push(t("Flood reports often don't say how bad it was, or whether people died."));
  if (c.kind === "FF" && age < FLOODS_LATE_MS) out.push(t("Flooding is often reported days later."));
  return out;
}
