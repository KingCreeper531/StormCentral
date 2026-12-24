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
  return {
    kind: warning.kind,
    issued: warning.issued,
    ended: warning.ended,
    tornadoes: tornadoes.length,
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
}

/** The sentences, in this order: what was reported, when the first tornado was, tornadoes just before or after, what may be missing. */
export function cameWords(c: WhatCame, t: Translator, show: Shown, now: number): string[] {
  const age = now - Date.parse(c.ended);
  const soFar = age < SO_FAR_MS;
  const things = [
    c.tornadoes && t.plural(c.tornadoes, "{n} tornado report", "{n} tornado reports"),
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
    else out.push(t(soFar ? "Nobody has reported anything inside it so far." : "Nobody reported anything inside it."));
  }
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
  if (soFar) out.push(t("Reports often come in hours later."));
  else if (!things.length) out.push(t("That doesn't mean nothing happened: at night and where few people live, much is never reported."));
  if (c.kind === "FF" && age < FLOODS_LATE_MS) out.push(t("Flooding is often reported days later."));
  return out;
}
