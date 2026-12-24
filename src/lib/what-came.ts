/**
 * What came of a warning that's over: the storm reports from inside it, counted, and put into two or three sentences.
 * It never judges the warning. What counts: a report inside the outline the warning began with, or up to EDGE_KM outside
 * (reports are given to about a kilometer), from its start to its end. Tornadoes up to BESIDE_MIN before or after are told apart.
 */
import type { StormReport } from "./feeds/storm-reports";
import { reportMagnitude } from "./feeds/storm-parse";
import { distanceToGeometryKm, type PolygonalGeometry } from "./geo";
import type { Translator } from "./i18n/core";
import type { CameKind } from "./what-came-key";

export const EDGE_KM = 1;
export const BESIDE_MIN = 15;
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
}

export interface WhatCame {
  kind: CameKind;
  issued: string;
  ended: string;
  tornadoes: number;
  /** From the tornado reports' own words: the strongest rating, and the longest path in km. */
  rating: { ef: number; atLeast: boolean } | null;
  pathKm: number | null;
  /** The most people a single report says died, and how many reports speak of dead. Never a sum: reports of one storm repeat them. */
  deaths: number;
  deathReports: number;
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
  const ratings = [...text.matchAll(/\b(?:(at least (?:an? )?|a? ?minimum of (?:an? )?)|(below (?:an? )?|(?:higher|lower|stronger|weaker|less|more) than (?:an? )?))?EF ?-? ?([0-5])\b/gi)];
  // "Below EF0" is no rating, and like two different ones it leaves none.
  const efs = new Set(ratings.map((m) => (m[2] ? NaN : Number(m[3]))));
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
  return { ef: efs.size === 1 && ef! >= 0 ? ef! : null, atLeast: ratings.some((m) => !!m[1]), pathMi: lengths.size === 1 && pathMi! > 0 && pathMi! <= 300 ? pathMi! : null };
}

/** The Weather Service writes deaths at the front of a remark: "*** 9 FATAL_ 100 INJ ***". */
export const deathsIn = (remark: string | null): number => Number(/^\W*\*\*\*\s*(\d{1,3})\s+FATAL/i.exec(remark ?? "")?.[1] ?? 0);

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
  // Of several, one that no other warning held says more.
  const beside = (minutes: (at: number) => number): Beside | null =>
    (timed ? near : [])
      .filter((x) => x.what === "tornado")
      .map((x) => ({ r: x.r, minutes: Math.round(minutes(x.at) / MIN) }))
      .filter((x) => x.minutes > 0 && x.minutes <= BESIDE_MIN)
      .map((x) => ({ minutes: x.minutes, warned: warnedAt(x.r) }))
      .sort((a, b) => Number(a.warned) - Number(b.warned) || a.minutes - b.minutes)[0] ?? null;
  const tornadoes = of("tornado");
  const words = tornadoes.map((x) => tornadoWords(x.r.remark));
  const strongest = words.filter((w) => w.ef != null).sort((a, b) => b.ef! - a.ef! || Number(b.atLeast) - Number(a.atLeast))[0];
  // The Weather Service marks the drowned of a rip current the same way: only what the warning was about.
  const dead = inside.filter((x) => x.what !== "other").map((x) => deathsIn(x.r.remark)).filter((n) => n > 0);
  const longest = Math.max(0, ...words.map((w) => w.pathMi ?? 0));
  return {
    kind: warning.kind,
    issued: warning.issued,
    ended: warning.ended,
    tornadoes: tornadoes.length,
    rating: strongest ? { ef: strongest.ef!, atLeast: strongest.atLeast } : null,
    pathKm: longest ? longest * 1.609344 : null,
    deaths: Math.max(0, ...dead),
    deathReports: dead.length,
    page,
    waterspouts: of("waterspout").length,
    funnels: of("funnel").length,
    hail: { n: of("hail").length, mm: most("hail", "length") },
    wind: { n: of("wind").length, ms: most("wind", "speed") },
    damage: of("damage").length,
    floods: of("flood").length,
    others: of("other").length,
    firstTornado: timed && tornadoes.length ? Math.round((Math.min(...tornadoes.map((x) => x.at)) - from) / MIN) : null,
    before: beside((at) => from - at),
    after: beside((at) => at - to),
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
  if (c.deaths)
    out.push(
      c.deathReports > 1
        ? t.plural(c.deaths, "One report alone says that {n} person died.", "One report alone says that {n} people died.")
        : t.plural(c.deaths, "A report from inside it says that {n} person died.", "A report from inside it says that {n} people died."),
    );
  const tornado = tornadoText(c, t, show);
  if (tornado) out.push(tornado);
  // "The first came after" would be wrong beside one that came before.
  if (c.firstTornado != null && (!c.before || c.before.warned)) {
    out.push(c.firstTornado === 0 ? t("The first tornado report is from the minute the warning came.") : t.plural(c.firstTornado, "The first tornado report came {n} minute after the warning.", "The first tornado report came {n} minutes after the warning."));
  }
  if (c.before) {
    const { minutes, warned } = c.before;
    out.push(
      warned
        ? t.plural(minutes, "A tornado was reported {n} minute before it, when another tornado warning was in effect there.", "A tornado was reported {n} minutes before it, when another tornado warning was in effect there.")
        : t.plural(minutes, "A tornado was reported {n} minute before it.", "A tornado was reported {n} minutes before it."),
    );
  }
  if (c.after) {
    const { minutes, warned } = c.after;
    out.push(
      warned
        ? t.plural(minutes, "A tornado was reported {n} minute after its end, when another tornado warning was in effect there.", "A tornado was reported {n} minutes after its end, when another tornado warning was in effect there.")
        : t.plural(minutes, "A tornado was reported {n} minute after its end.", "A tornado was reported {n} minutes after its end."),
    );
  }
  // On April 27, 2011 an EF5 crossed warned areas that have no report: it's filed where it touched down.
  const crossed = c.kind === "TO" && !c.tornadoes;
  if (crossed) out.push(t("A long tornado is often reported only where it began, so one may have crossed this area without a report here."));
  if (soFar) out.push(t("Reports often come in hours later."));
  else if (!things.length && !crossed) out.push(t("That doesn't mean nothing happened: at night and where few people live, much is never reported."));
  if (c.kind === "FF" && age < FLOODS_LATE_MS) out.push(t("Flooding is often reported days later."));
  return out;
}
