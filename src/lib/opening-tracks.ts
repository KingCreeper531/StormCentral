/**
 * The storms behind "Storm tracking", ready to draw: the lines of the list
 * and the marks on the map, made from the same rows so both always say the
 * same words and times. And what a screen reader is told when a warning is
 * new. Pure, like lib/opening.
 */
import type { WeatherAlert } from "./api/types";
import { compassWord } from "./alerting/extras";
import { dangerLevel, newsFor, remember, type Told } from "./alerting/told";
import { geometryContains, haversineKm, type LatLon } from "./geo";
import type { StormMark, StormMarkKind } from "./map-marks";
import { bothAdvice, describeWarning, HAIL_IN, placeInSentence, type Opening, type Place, type Speaking, type TrackingRow } from "./opening";
import { stormPosition } from "./storm-eta";
import { slabLevel } from "./warning-advice";
import { atSide, oneStop } from "./weather/say-time";
import { formatters } from "./weather/units";

/** One line of the storm tracking list, with the words the smaller places use. */
export interface TrackLine extends TrackingRow {
  id: string;
  /** Which sign it carries. */
  kind: StormMarkKind;
  /** For narrow lists: "Heaviest rain, hail", "Rotation, 7 mi south". */
  shortTitle: string;
  /** For the smallest labels on the map: "Rain, hail", "Rotation". */
  tag: string;
  /** The label on the map, under the time: "Heaviest rain and hail," / "7 mi west now". */
  label: readonly string[];
}

/** Lists and maps show this many storms before "2 more". */
export const MAX_TRACKS = 3;

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const noStop = (s: string) => s.replace(/\.$/, "");

function trackLine(row: TrackingRow, place: Place, say: Speaking): TrackLine {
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
      shortTitle: t("Rotation, {distance} {side}", vars),
      tag: t("Rotation"),
      label: [t("Rotation passes"), name ? t("{distance} {side} of {place}", { ...vars, place: name }) : t("{distance} {side}", vars)],
    };
  }
  const p = stormPosition(s, place, now);
  const hail = (s.maxHailIn ?? 0) >= HAIL_IN;
  const rotating = s.level >= 3;
  const where = noStop(t("{distance} {side} now.", { distance: fmt.distanceKm(p.distanceKm), side: atSide(t(compassWord(p.bearingDeg)), t) }));
  return {
    ...row,
    id,
    kind: rotating ? "rotation" : hail ? "hail" : "rain",
    shortTitle: !rotating && hail ? t("Heaviest rain, hail") : row.title,
    tag: rotating ? t("Rotation") : hail ? t("Rain, hail") : t("Rain"),
    label: [`${row.title},`, lowerFirst(where)],
  };
}

/** The storm tracking rows as lines to draw, soonest first. */
export const trackLines = (rows: readonly TrackingRow[], place: Place, say: Speaking): TrackLine[] => rows.map((r) => trackLine(r, place, say));

/** The storms to show when there isn't room for all: rotating ones before the rest, then the soonest; in order of time. */
export function mainTracks(lines: readonly TrackLine[], max = MAX_TRACKS): TrackLine[] {
  if (lines.length <= max) return [...lines];
  return [...lines]
    .sort((a, b) => Number(b.kind === "rotation") - Number(a.kind === "rotation") || a.at - b.at)
    .slice(0, max)
    .sort((a, b) => a.at - b.at);
}

/** The only storm on its way leads the page, which said all of it already: the list has nothing to add. */
export const saidByLead = (o: Pick<Opening, "kind" | "storm">, lines: readonly TrackLine[]) => o.kind === "storm" && lines.length === 1 && lines[0]!.storm === o.storm?.storm;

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
export type Said = Told;

/** How serious a warning reads: red above orange, whatever it's called, then its danger. */
const seriousness = (a: WeatherAlert) => (slabLevel(a) === "red" ? 4 : 0) + dangerLevel(a);

/**
 * The sentences for the warnings to act on now that haven't been said yet,
 * most urgent first, or null. By the rules of the notifications
 * (alerting/told.ts), wherever the place is: an update is only said again
 * when it became something worse (a tornado emergency, a tornado seen).
 * Notes them in `said`.
 */
export function announceNew(alerts: readonly WeatherAlert[], said: Said, place: Place, say: Speaking): string | null {
  const news = newsFor(said, alerts.filter(slabLevel), "", say.now, seriousness);
  if (!news.length) return null;
  // A tornado and a flash flood at once: "take cover" and "higher ground" in one breath would contradict each other.
  // The one that leads says its action, and what to do about both comes last.
  const lead = alerts.find((a) => bothAdvice(a, alerts, say.t));
  let both = false;
  const out = news.map((n) => {
    remember(said, n);
    const w = describeWarning(n.a, place, say, { applies: true });
    const joint = !!bothAdvice(n.a, alerts, say.t);
    both ||= joint;
    return [`${[w.name, w.until].filter(Boolean).join(" ")}.`, (!joint || n.a.id === lead?.id) && `${w.action}.`, w.inside].filter(Boolean).join(" ");
  });
  if (both && lead) out.push(bothAdvice(lead, alerts, say.t)!.text);
  return oneStop(out.join(" "));
}
