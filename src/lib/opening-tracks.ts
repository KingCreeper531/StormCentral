/**
 * The storms behind "Storm tracking", ready to draw: the lines of the list
 * and the marks on the map, made from the same rows so both always say the
 * same words and times. And what a screen reader is told when a warning is
 * new. Pure, like lib/opening.
 */
import { deviceByName } from "./clock";
import type { WeatherAlert } from "./api/types";
import { dangerLevel, endOf, isOver, namesOf, newsFor, openEnded, remember, type Told } from "./alerting/told";
import { compassWord, geometryContains, haversineKm, type LatLon } from "./geo";
import type { Translator } from "./i18n/core";
import type { StormMark, StormMarkKind } from "./map-marks";
import { bothAdvice, describeWarning, HAIL_IN, placeInSentence, type Opening, type Place, type Speaking, type TrackingRow } from "./opening";
import { stormPosition } from "./storm-position";
import { slabLevel } from "./warning-advice";
import { atSide, oneStop, withArticle } from "./weather/say-time";
import { formatters } from "./weather/units";

/** One line of the storm tracking list, with the words the smaller places use. */
export interface TrackLine extends TrackingRow {
  id: string;
  /** Which sign it carries. */
  kind: StormMarkKind;
  /** For the smallest labels on the map: "Rain, hail", "Rotating storm". */
  tag: string;
  /** What it means for the place, first in plain words, then what else there is to know. */
  plain: { head: string; rest: string; /** What its rotation means, also part of `rest`: not for the storm that leads for its rain, whose heading says it (`asRain`). */ risk: string | null; /** What to do about that, where there's room. */ act: string | null };
  /** The label on the map, under the time: "Heaviest rain and hail," / "7 mi west now". */
  label: readonly string[];
}

const TORNADO_ACT = "If a tornado warning covers you, take cover at once.";

/**
 * How far a storm may be off its track, for every minute until then. The radar network's own tracking is off by
 * about 5 km after 15 minutes and 10 km after 30 on average (J. T. Johnson and others, Weather and Forecasting 13,
 * 1998, as quoted; the paper itself wasn't read). This is half as much again: a miss nobody can be sure of isn't
 * called one.
 */
export const TRACK_OFF_KM_PER_MIN = 0.5;
/** Whether a storm passes the place by more than its track may be off. */
export const surelyMisses = (closestKm: number, minutes: number) => closestKm > Math.max(0, minutes) * TRACK_OFF_KM_PER_MIN;

/**
 * What's coming, for someone without a word of weather. Only what the radar and the track say: a storm turns
 * where the radar shows rotation, and no tornado is there for that; and a storm only "passes by" when its track can be trusted to miss.
 */
function plainWords(row: TrackingRow, kind: StormMarkKind, vars: { distance: string; side: string } | null, t: Translator, calm: boolean, covered: boolean): TrackLine["plain"] {
  const about = row.vague ? t("Within the hour.") : t("About {time}.", { time: withArticle(row.time, t) });
  // A tornado came at 1 of 200 of them (lib/rotation-rule). Said only where it's known that no warning holds at the storm or for the place.
  const turns = row.storm.level >= 3;
  const risk = !turns ? null : calm ? t("The radar sees it spinning. Most storms like it don't make a tornado.") : t("The radar sees it spinning.");
  const act = turns && !covered ? t(TORNADO_ACT) : null;
  const say = (head: string, ...rest: (string | null)[]) => ({ head, rest: oneStop(rest.filter(Boolean).join(" ")), risk, act });
  if (vars && "closestKm" in row.storm) {
    const sure = surelyMisses(row.storm.closestKm, row.minutes);
    return say(sure ? t("Rotating storm passes by") : t("Rotating storm may pass close by"), sure ? t("{distance} {side}.", vars) : t("About {distance} {side}.", vars), risk);
  }
  return say(kind === "rotation" ? t("Rotating storm heading here") : kind === "hail" ? t("Heavy rain and hail here")   : "onlyRain" in row.storm && row.storm.onlyRain ? t("Storm with rain near you") : t("Heavy rain here"), about, row.asRain ? null : risk);
}

/** Lists and maps show this many storms before "2 more". */
export const MAX_TRACKS = 3;

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const noStop = (s: string) => s.replace(/\.$/, "");

function trackLine(row: TrackingRow, place: Place, say: Speaking, calm: boolean, covered: boolean): TrackLine {
  const { t, units, now } = say;
  const { storm: s, from } = row;
  const fmt = formatters(units);
  const id = `${from}-${s.id}`;
  if (from === "passing" && "closestKm" in s) {
    const vars = { distance: fmt.distanceKm(s.closestKm), side: atSide(t(compassWord(s.sideDeg)), t) };
    const name = placeInSentence(place.name);
    return {
      ...row,
      id,
      kind: "rotation",
      tag: t("Rotating storm"),
      plain: plainWords(row, "rotation", vars, t, calm, covered),
      label: [surelyMisses(s.closestKm, row.minutes) ? t("Rotating storm passes") : t("Rotating storm may pass"), name ? t("{distance} {side} of {place}", { ...vars, place: name }) : t("{distance} {side}", vars)],
    };
  }
  const p = stormPosition(s, place, now);
  const hail = (s.maxHailIn ?? 0) >= HAIL_IN;
  const rotating = s.level >= 3 && !row.asRain;
  // Nothing else on the map says it of one that is told for its rain or hail.
  const named = (what: string) => (row.asRain ? t("{what}, storm spins", { what }) : what);
  const where = noStop(t("{distance} {side} now.", { distance: fmt.distanceKm(p.distanceKm), side: atSide(t(compassWord(p.bearingDeg)), t) }));
  const kind = rotating ? "rotation" : hail ? "hail" : "rain";
  return {
    ...row,
    id,
    kind,
    plain: plainWords(row, kind, null, t, calm, covered),
    tag: rotating ? t("Rotating storm") : named(hail ? t("Rain, hail") : t("Rain")),
    label: [`${named(row.title)},`, lowerFirst(where)],
  };
}

/** The storm tracking rows as lines to draw, soonest first. `calm`: whether a rotating storm may be spoken of calmly; by what the storm itself knows when it's left out. `covered`: a tornado warning is in effect for the place, and nothing says "if one covers you". */
export const trackLines = (rows: readonly TrackingRow[], place: Place, say: Speaking, calm: (s: TrackingRow["storm"]) => boolean = (s) => !!s.unwarned, covered = false): TrackLine[] => rows.map((r) => trackLine(r, place, say, calm(r.storm), covered));

/** The storms to show when there isn't room for all: the next one to come, then rotating ones before the rest; in order of time. With room for one, a rotating one. */
export function mainTracks(lines: readonly TrackLine[], max = MAX_TRACKS): TrackLine[] {
  if (lines.length <= max) return [...lines];
  const next = max > 1 ? lines.reduce((a, b) => (b.at < a.at ? b : a)) : null;
  return [...lines]
    .sort((a, b) => Number(b === next) - Number(a === next) || Number(b.storm.level >= 3) - Number(a.storm.level >= 3) || a.at - b.at)
    .slice(0, max)
    .sort((a, b) => a.at - b.at);
}

/** What to do about a storm that spins and leads the page: its heading says it, for all of them. */
export const actOfLead = (o: Pick<Opening, "kind" | "storm">, lines: readonly TrackLine[], t: Translator): string | null =>
  // One that is overhead has no line.
  (o.kind === "storm" && o.storm?.here && o.storm.storm && (o.storm.storm.level >= 3 || "turns" in o.storm.storm) ? t(TORNADO_ACT) : null) ||
  (o.kind === "storm" && lines.find((l) => l.storm.id === o.storm?.storm?.id)?.plain.act) || null;

/** The only storm on its way leads the page, which said all of it already: the list has nothing to add. */
export const saidByLead = (o: Pick<Opening, "kind" | "storm">, lines: readonly TrackLine[]) => o.kind === "storm" && lines.length === 1 && lines[0]!.storm.id === o.storm?.storm?.id;

/**
 * Whether the storm tracking has a time for this warning's storm: one that
 * arrives while the warning leads, or any storm inside the warning's area.
 * Its full text then leaves out the arrival worked out from its own motion
 * line: one storm, one time.
 */
export function hasTrackedTime(a: Pick<WeatherAlert, "id" | "geometry">, lines: readonly TrackLine[], lead: Pick<WeatherAlert, "id"> | null, place: LatLon, now: number): boolean {
  return lines.some((l) => (l.from === "arriving" && a.id === lead?.id) || geometryContains(a.geometry, stormPosition(l.storm, place, now)));
}

/** The same storms as marks for the map (StormMarksLayer, useWarningFrame). */
export function stormMarks(lines: readonly TrackLine[], place: LatLon, now: number): StormMark[] {
  return lines.map((l) => {
    const { lat, lon } = stormPosition(l.storm, place, now);
    return {
      id: l.id,
      cell: l.storm.id,
      tvs: l.storm.tvs,
      kind: l.kind,
      scan: { lat: l.storm.lat, lon: l.storm.lon },
      now: { lat, lon },
      headingDeg: l.storm.headingDeg,
      speedKt: l.storm.speedKt,
      at: l.at,
      time: l.time,
      lines: l.label,
      short: l.tag,
    };
  });
}

/** A storm that moved less than this since its mark was drawn doesn't need drawing again. */
const MOVED_KM = 1;

/**
 * Whether two sets of marks look the same on a map: the same storms, words,
 * times and tracks, and none has moved a kilometre. The clock ticking alone
 * then changes nothing, and the map isn't drawn again.
 */
export function sameMarks(a: readonly StormMark[], b: readonly StormMark[]): boolean {
  return (
    a.length === b.length &&
    a.every((m, i) => {
      const n = b[i]!;
      return (
        m.id === n.id && m.kind === n.kind && m.tvs === n.tvs && m.time === n.time && m.short === n.short && m.headingDeg === n.headingDeg && m.speedKt === n.speedKt &&
        m.scan?.lat === n.scan?.lat && m.scan?.lon === n.scan?.lon &&
        m.lines.length === n.lines.length && m.lines.every((x, k) => x === n.lines[k]) &&
        haversineKm(m.now, n.now) < MOVED_KM
      );
    })
  );
}

/* ---------- Saying a new warning out loud ---------- */

/** What was said already. */
export interface Said extends Told {
  /** Until when a warning was said to last, by its names. */
  until?: Record<string, number>;
}

/** How serious a warning reads: red above orange, whatever it's called, then its danger. */
const seriousness = (a: WeatherAlert) => (slabLevel(a) === "red" ? 4 : 0) + dangerLevel(a);

/**
 * The sentences for the warnings to act on now that haven't been said yet,
 * most urgent first, or null. By the rules of the notifications
 * (alerting/told.ts), wherever the place is: an update is only said again
 * when it became something worse (a tornado emergency, a tornado seen).
 * Notes them in `said`. While the place's zone isn't known it leaves the end out: in the device's it would be another
 * hour than the page's a moment later. `announceLonger` says it once the zone is here.
 */
export function announceNew(alerts: readonly WeatherAlert[], said: Said, place: Place, say: Speaking): string | null {
  const news = newsFor(said, alerts.filter(slabLevel), "", say.now, seriousness);
  if (!news.length) return null;
  const timeless = deviceByName(say.timeZone);
  // A tornado and a flash flood at once: "take cover" and "higher ground" in one breath would contradict each other.
  // The one that leads says its action, and what to do about both comes last.
  const lead = alerts.find((a) => bothAdvice(a, alerts, say.t));
  let both = false;
  const out = news.map((n) => {
    remember(said, n);
    noteUntil(said, [n.event, n.a.id], timeless ? UNSAID : untilOf(n.a, say.now));
    const w = describeWarning(n.a, place, say, { applies: true });
    const joint = !!bothAdvice(n.a, alerts, say.t);
    both ||= joint;
    return [`${[w.name, !timeless && w.until].filter(Boolean).join(" ")}.`, (!joint || n.a.id === lead?.id) && `${w.action}.`, w.inside].filter(Boolean).join(" ");
  });
  if (both && lead) out.push(bothAdvice(lead, alerts, say.t)!.text);
  return oneStop(out.join(" "));
}

/** Its end hasn't been said. */
const UNSAID = 0;
/** Until further notice is the latest there is: the next message about it says nothing new. */
const untilOf = (a: WeatherAlert, now: number) => (openEnded(a) ? Infinity : endOf(a, now));

const noteUntil = (said: Said, names: readonly string[], until: number) => {
  said.until ??= {};
  for (const name of names) said.until[name] = until;
};

/**
 * That a warning which was said already lasts longer now: once for each later end, or null; and the end `announceNew`
 * left out. It's no new warning and nothing worse, so it's for the quiet voice. Call it after `announceNew`, which says the end itself.
 */
export function announceLonger(alerts: readonly WeatherAlert[], said: Said, place: Place, say: Speaking): string | null {
  const out: string[] = [];
  if (deviceByName(say.timeZone)) return null;
  for (const a of alerts) {
    // One without an end that can be read (`readable` leaves it empty) has nothing to be later than.
    if (!slabLevel(a) || isOver(a, say.now) || !(a.ends || a.expires)) continue;
    const names = namesOf(a, said, "");
    const told = names.map((name) => said.until?.[name]).filter((at) => at != null);
    if (!told.length) continue;
    const [was, until] = [Math.max(...told), untilOf(a, say.now)];
    // Its next update may name only this message.
    noteUntil(said, names, Math.max(was, until));
    // (Until further notice, and still: no number.)
    if (!(until - was >= 60_000)) continue;
    const w = describeWarning(a, place, say, { applies: true });
    if (w.until) out.push(was === UNSAID ? `${w.name} ${w.until}.` : say.t("{warning} now {until}.", { warning: w.name, until: w.until }));
  }
  return out.length ? oneStop(out.join(" ")) : null;
}
