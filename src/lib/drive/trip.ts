/** A trip as the page shows it, from what the drive server and the warnings say. Pure; the names of towns are put in by who has them. */
import type { WeatherAlert } from "../api/types";
import type { Crossing } from "../water-marks/crossings";
import { alertCategory, calledEvent } from "../alerts";
import type { AirportNow } from "../aviation/now";
import type { LatLon, PolygonalGeometry } from "../geo";
import { isStormWatch, slabLevel } from "../warning-advice";
import { abroadOn } from "./abroad";
import { alertsAlong, type AlertAlong, type DrivePoint, endOf, hasOutline } from "./alerts-along";
import type { DriveAnswer } from "./answer";
import { closedOn, NOT_PLACED } from "./closures";
import { type Flooding, floodingAlong, isFlashFlood } from "./flooding";
import { type Kind, kindsOf, NO_FORECAST, weigh, WEIGHT } from "./kinds";
import { type Reported, reportedAlong } from "./reported";

export interface Stretch {
  /** Seconds after leaving, and km from the start. */
  from: number;
  to: number;
  fromKm: number;
  toKm: number;
  /** The towns at its two ends. */
  start: string | null;
  end: string | null;
  zone: string;
  /** Worst first; empty when the forecast has none of them, null when there's no forecast. */
  kinds: Kind[] | null;
  /** Ice is possible, but not where the road is: too warm there, all along the stretch. The page says so, or the line would look wrong. */
  iceNearby: boolean;
  /** °C */
  low: number | null;
  high: number | null;
  /** The alerts on it, worst first: never drawn or told like a stretch without one, whatever the forecast has. */
  warned: StretchAlert[];
}

export interface StretchAlert {
  event: string;
  act: boolean;
  /** In effect when they'd be there; otherwise only right now. */
  then: boolean;
  /** On all of the stretch, not only a part. */
  whole: boolean;
}

export interface TripWarning {
  event: string;
  /** "PDS" where it's a particularly dangerous situation: that's in its name (i18n/alert-name). */
  tags: string[];
  /** Tornado, thunderstorm, flash flood and the like: something to take cover from. */
  act: boolean;
  /** Epoch ms; null when it's out until further notice. */
  ends: number | null;
  zone: string;
  parts: { from: number; to: number }[];
}

export interface Trip {
  /** Epoch ms. */
  leave: number;
  seconds: number;
  km: number;
  roads: string[];
  /** How far the start and the end are from the nearest road we have (km). */
  off: [number, number];
  /** Roads closed in winter that this way goes around, and those it uses of which we don't know where they're closed. */
  around: string[];
  unchecked: string[];
  zones: [start: string, end: string];
  /** Null without a forecast of ours; the warnings are still there. */
  stretches: Stretch[] | null;
  /** Which stretch is worst; null when nothing on the way is in the forecast. */
  worst: number | null;
  /** Cold enough somewhere on the way for ice to be what matters. */
  cold: boolean;
  /** Part of the way is further ahead than thunderstorms are forecast by the hour. */
  thunderUnknown: boolean;
  /** When the run of the forecast began (epoch ms). */
  run: number | null;
  /** In effect at a place when they get there. */
  warnings: TripWarning[];
  /** To take cover from, out right now anywhere on the way, whenever they'd be there. */
  now: TripWarning[];
  /** The others out right now on the way that should have ended by the time they're there: a watch can be extended, and a flooded road stays flooded. */
  over: TripWarning[];
  /** What airports beside the way report right now, for the part they reach within the hour (reported.ts). */
  reported: Reported[];
  /** Roads that go under water, where a flash flood warning is out on the way (flooding.ts); null without one. */
  flooding: Flooding | null;
  /** Some warnings couldn't be had: then none of the lists says that there are no others. */
  incomplete: boolean;
  /** Countries the way goes through where nobody's warnings are looked at. As with `incomplete`, no list is the whole one then. */
  abroad: ("Canada" | "Mexico")[];
  /** When the warnings were last looked at (epoch ms); null when they couldn't be at all. */
  checked: number | null;
  /** How old that was when this was answered (ms). */
  age: number;
  /** Leaving an hour later each: how bad the forecast is on the way (null where it doesn't reach, or not for thunderstorms when those count), and whether a warning, watch or advisory is in effect. */
  times: { leave: number; score: number | null; warned: boolean }[];
  /** The first of those that is clearly better and has nothing in effect on the way. None while a warning to take cover from or a storm watch is out on it, ice is reported on it, or some couldn't be checked. */
  better: number | null;
}

/** To act on at once beside what the app shows in red or orange everywhere (`slabLevel`): what runs longer, and what isn't weather but closes the road. */
const ACT = /^(Storm Surge|Hurricane|Typhoon|Tsunami|Avalanche|Civil Danger|Earthquake|Fire|Hazardous Materials|Law Enforcement|Nuclear Power Plant|Radiological Hazard|Shelter In Place|Volcano) Warning$|^(?:Evacuation Immediate|Civil Emergency Message|Local Area Emergency)$/;
const isAct = (a: WeatherAlert) => slabLevel(a) !== null || ACT.test(a.event);
/** On the beach, in the garden or in the lungs. The page says that these aren't listed, and neither are other statements: change both together. */
const NOT_ON_ROADS = /Rip Current|Beach|Surf|Frost|Freeze|Air Quality|Low Water/;
/** Statements by name only: about floods and storms, or what closes roads. */
const COUNTS_TOO = /^(Flood|Flash Flood|Severe Weather) Statement$|^Civil Emergency Message$|^Local Area Emergency$/;
/** For ships, and for a long bridge: only listed where the way lies over the water for a while. */
const SEA = /^(?:Gale|Storm|Hurricane Force Wind) Warning$/;
const matters = (a: WeatherAlert) => {
  const c = a.category ?? alertCategory(a.event);
  return ((c === "warning" || c === "watch" || c === "advisory") && !NOT_ON_ROADS.test(a.event)) || COUNTS_TOO.test(a.event);
};

/** 37 °F. Above it nothing freezes on the road; what the rule has found is up to 25 km away (drive-server/weather.ts). */
const TOO_WARM = 2.8;
/** 41 °F: from here down the page speaks of ice. */
const COLD = 5;
/** The Blend has thunder by the hour for so long after a run began. */
const THUNDER_MS = 36 * 3_600_000;
/** Half as bad, and bad enough now for it to be worth the wait. */
const WORTH = 8;
const CLEARLY = 0.5;

/** The alerts by name: a storm goes through a dozen zones, each with its own of the same name. */
function byName(found: AlertAlong[], zoneAt: (km: number) => string): TripWarning[] {
  const out = new Map<string, TripWarning>();
  for (const { alert, parts } of found) {
    const until = endOf(alert);
    const ends = Number.isFinite(until) ? until : null;
    const event = calledEvent(alert);
    const tags = alert.tags.filter((x) => x === "PDS");
    const key = `${event}|${ends}|${tags}`;
    const same = out.get(key);
    if (!same) out.set(key, { event, tags, act: isAct(alert), ends, zone: zoneAt(parts[0]!.from), parts: parts.map((p) => ({ ...p })) });
    else same.parts.push(...parts.map((p) => ({ ...p })));
  }
  for (const w of out.values()) {
    w.parts.sort((a, b) => a.from - b.from);
    const joined: TripWarning["parts"] = [];
    for (const p of w.parts) {
      const last = joined.at(-1);
      if (last && p.from - last.to <= 5) last.to = Math.max(last.to, p.to);
      else joined.push(p);
    }
    w.parts = joined;
  }
  const rank = (w: TripWarning) => (w.act ? 0 : /Warning|Emergency/.test(w.event) ? 1 : /Advisory/.test(w.event) ? 2 : 3);
  return [...out.values()].sort((a, b) => rank(a) - rank(b) || a.parts[0]!.from - b.parts[0]!.from);
}

/** The alerts over a stretch of the way, each name once. `last`: the stretch the way ends with. */
function alertsOn({ fromKm, toKm }: Pick<Stretch, "fromKm" | "toKm">, last: boolean, there: TripWarning[], now: TripWarning[]): StretchAlert[] {
  const out = new Map<string, StretchAlert>();
  for (const [list, then] of [[there, true], [now, false]] as const)
    for (const { event, act, parts } of list) {
      // One at the very door has no length: its place is the first or the last stretch.
      const on = parts.filter((p) => (p.from < toKm && p.to > fromKm) || (p.from <= fromKm && p.to >= fromKm) || (last && p.to >= toKm));
      if (!on.length) continue;
      const whole = on.some((p) => p.from <= fromKm + 1 && p.to >= toKm - 1);
      const same = out.get(event);
      if (!same) out.set(event, { event, act, then, whole });
      else if (same.then === then) same.whole ||= whole;
    }
  // "Now" comes after "then": those to act on first all the same.
  return [...out.values()].sort((a, b) => Number(b.act) - Number(a.act));
}

/** What stands for a place when places are joined: its worst kind. */
const mainOf = (bits: number): Kind | "none" | "unknown" => (bits === NO_FORECAST ? "unknown" : (kindsOf(bits)[0] ?? "none"));

/** Places next to each other with the same worst thing, as [first, last]. One place alone between two alike goes with them, unless it's worse. */
export function joined(bits: readonly number[]): [first: number, last: number][] {
  const main = bits.map(mainOf);
  const weight = (m: (typeof main)[number]) => (m === "none" ? 0 : m === "unknown" ? Infinity : WEIGHT[m]);
  for (let i = 1; i < main.length - 1; i++) if (main[i - 1] === main[i + 1] && weight(main[i]!) < weight(main[i - 1]!) && main[i - 1] !== "unknown") main[i] = main[i - 1]!;
  const out: [number, number][] = [];
  main.forEach((m, i) => {
    if (i && m === main[i - 1]) out.at(-1)![1] = i;
    else out.push([i, i]);
  });
  return out;
}

export interface WarningsNow {
  alerts: readonly WeatherAlert[];
  incomplete: boolean;
  checked: number | null;
  age?: number;
  /** The exact outline of an alert for whole zones, where it's known. */
  exact?: (a: WeatherAlert) => PolygonalGeometry | null;
  /** What every airport reports, where that's known. */
  airports?: readonly AirportNow[] | null;
  /** The roads that go under water. Only asked for where a flash flood warning is on the way. */
  crossings?: () => Promise<readonly Crossing[]>;
}

/** The second: the places somebody asked for, which may lie far from the first and last road there is. */
export async function makeTrip(answer: DriveAnswer, [start, goal]: readonly [LatLon, LatLon], leave: number, warnings: WarningsNow, town: (at: LatLon) => Promise<string | null>): Promise<Trip> {
  const { line, places, weather } = answer;
  const last = line.at(-1)!;
  const alerts = warnings.alerts.filter(matters);
  // One without an outline can't be placed, so it may be on the way.
  const incomplete = warnings.incomplete || alerts.some((a) => !hasOutline(a));
  const zoneAt = (km: number) => {
    const on = places.findLast((p) => line[p.at]![3] <= km + 0.01) ?? places[0];
    return on?.zone ?? "";
  };
  // From door to door: the straight line to the first road and from the last one too.
  const whole: DrivePoint[] = [[start.lat, start.lon, 0, 0], ...(line as DrivePoint[]), [goal.lat, goal.lon, Math.max(last[2], answer.seconds), Math.max(last[3], answer.km)]];
  // As if they were everywhere at once, now.
  const atOnce = (way: readonly DrivePoint[]) => way.map(([lat, lon, , km]) => [lat, lon, 0, km] as DrivePoint);
  // The sea's, on the road alone: the straight line from a door may cross a bay that the way goes around.
  const road = line as DrivePoint[];
  const seaAlerts = warnings.exact
    ? alertsAlong(atOnce(road), warnings.checked ?? leave, warnings.alerts.filter((a) => SEA.test(a.event)).map((a) => ({ ...a, onset: undefined, effective: "", expires: "", ends: null }))).flatMap(({ alert: { id } }) => {
        const a = warnings.alerts.find((x) => x.id === id)!;
        const geometry = warnings.exact!(a);
        return geometry ? [{ ...a, geometry }] : [];
      })
    : [];
  const along = (at: number) => [...alertsAlong(whole, at, alerts), ...alertsAlong(road, at, seaAlerts, true)];
  const there = along(leave);
  const nowAt = warnings.checked ?? leave;
  const out = [...alertsAlong(atOnce(whole), nowAt, alerts), ...alertsAlong(atOnce(road), nowAt, seaAlerts, true)];
  const now = byName(out.filter((x) => isAct(x.alert)), zoneAt);
  const then = byName(there, zoneAt);
  const later = new Set(there.map((x) => x.alert));
  const over = byName(out.filter((x) => !isAct(x.alert) && !later.has(x.alert)), zoneAt);
  const abroad = abroadOn(whole);
  const reported = reportedAlong(places.map(({ at, zone }) => ({ lat: line[at]![0], lon: line[at]![1], seconds: line[at]![2], km: line[at]![3], zone })), leave, nowAt + (warnings.age ?? 0), warnings.airports ?? []);

  // Now or then: water stays on a road, and a warning is mostly followed by another.
  const floods = [...new Set([...out, ...there].map((x) => x.alert))].filter(isFlashFlood);
  const flooding = floods.length ? floodingAlong(road, answer.roads, road[0]![3], floods, (await warnings.crossings?.().catch(() => [])) ?? []) : null;

  const cold = reported.some((r) => r.kind === "ice") || (!!weather && (weather.temp.some((v) => v === null || v <= COLD) || weather.kinds[0]!.some((b) => kindsOf(b).some((k) => k === "iceLikely" || k === "icePossible"))));
  const beyondThunder = (at: number) => !!weather && at + answer.seconds * 1000 > weather.run + THUNDER_MS;

  let stretches: Stretch[] | null = null;
  let worst: number | null = null;
  let times: Trip["times"] = [];
  let better: number | null = null;
  if (weather) {
    const bits = weather.kinds[0]!;
    const groups = joined(bits);
    const point = (place: number) => line[places[place]!.at]!;
    // A stretch begins halfway between the last place of the one before and its own first.
    const begins = groups.map(([first], g) => (g ? [2, 3].map((k) => (point(first - 1)[k]! + point(first)[k]!) / 2) : [0, 0]) as [number, number]);
    stretches = await Promise.all(
      groups.map(async ([first, final], g) => {
        const own = bits.slice(first, final + 1);
        const temps = weather.temp.slice(first, final + 1).filter((v) => v !== null);
        const main = mainOf(own.reduce((a, b) => (weigh(kindsOf(b).length ? b : 0) > weigh(a) ? b : a), own[0]!));
        const kinds = main === "unknown" ? null : (Object.keys(WEIGHT) as Kind[]).filter((k) => k === main || own.filter((b) => kindsOf(b).includes(k)).length * 3 >= own.length);
        const [from, fromKm] = begins[g]!;
        const [to, toKm] = begins[g + 1] ?? [last[2], last[3]];
        const [a, b] = [point(first), point(final)];
        const [start, end] = await Promise.all([town({ lat: a[0], lon: a[1] }), town({ lat: b[0], lon: b[1] })]);
        const low = temps.length ? Math.min(...temps) : null;
        // Of ice both "likely" and "possible" would say the same twice.
        return { from, to, fromKm, toKm, start, end, zone: places[first]!.zone, kinds: kinds?.filter((k) => !(k === "icePossible" && kinds.includes("iceLikely")) && !(k === "someSnow" && kinds.includes("snow"))) ?? null, iceNearby: !!kinds?.includes("icePossible") && !kinds.includes("iceLikely") && low !== null && low > TOO_WARM, low, high: temps.length ? Math.max(...temps) : null, warned: alertsOn({ fromKm, toKm }, g === groups.length - 1, then, [...now, ...over]) };
      }),
    );
    const badness = groups.map(([first, final]) => bits.slice(first, final + 1).reduce((n, b) => n + weigh(b), 0));
    const top = Math.max(0, ...groups.map((_, i) => WEIGHT[stretches![i]!.kinds?.[0] ?? "rain"] * (stretches![i]!.kinds?.length ? 1 : 0)));
    groups.forEach((_, i) => {
      const first = stretches![i]!.kinds?.[0];
      if (first && WEIGHT[first] === top && (worst === null || badness[i]! > badness[worst]!)) worst = i;
    });
    // Where thunderstorms count, an hour that is too far ahead for them isn't a better one, only one nobody can tell.
    const stormy = !cold || weather.kinds.some((all) => all.some((b) => kindsOf(b).includes("thunder")));
    times = weather.kinds.map((all, i) => {
      const at = leave + i * 3_600_000;
      const unknown = all.includes(NO_FORECAST) || (stormy && beyondThunder(at));
      return { leave: at, score: unknown ? null : all.reduce((n, b) => n + weigh(b), 0), warned: (i ? along(at) : there).length > 0 };
    });
    const mine = times[0]!.score;
    if (mine !== null && mine >= WORTH && !incomplete && !abroad.length && !now.length && !reported.some((r) => r.kind === "ice") && !over.some(isStormWatch)) {
      const found = times.findIndex((t, i) => i > 0 && t.score !== null && t.score <= mine * CLEARLY && !t.warned);
      if (found > 0) better = found;
    }
  }

  const roads = answer.roads.filter(([ref, km]) => ref && km > answer.km * 0.05).map(([ref]) => ref);
  return {
    leave,
    seconds: answer.seconds,
    km: answer.km,
    roads: roads.filter((r, i) => roads.indexOf(r) === i),
    off: answer.off,
    around: answer.around,
    unchecked: [...new Set(NOT_PLACED.filter((c) => closedOn(c, leave) && answer.roads.some(([ref]) => ref === c.ref)).map((c) => c.name))],
    zones: [zoneAt(0), zoneAt(last[3])],
    stretches,
    worst,
    cold,
    thunderUnknown: beyondThunder(leave),
    run: weather?.run ?? null,
    warnings: then,
    now,
    over,
    reported,
    flooding,
    incomplete,
    abroad,
    checked: warnings.checked,
    age: warnings.age ?? 0,
    times,
    better,
  };
}
