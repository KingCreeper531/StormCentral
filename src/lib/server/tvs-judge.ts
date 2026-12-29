import "server-only";
import { nearCanada } from "../abroad";
import type { AlertsResponse, WeatherAlert } from "../api/types";
import { national } from "../feeds/alerts";
import { hazardsFeed } from "../feeds/hazards";
import type { StormCell } from "../feeds/storm-cells";
import { trueNow } from "../feeds/true-time";
import { geometryContains, haversineKm, type LatLon } from "../geo";
import { LSR_HOURS } from "../early";
import { stormReportsFeed } from "../feeds/storm-reports";
import { radarSite } from "../radar/site-utils";
import { decide, moved, type Held, type Motion, type RadarScan, type RuleTvs } from "../tvs-rule";
import { REPORT_KM, REPORT_MS, speaksOfTornado } from "../tvs-warned";
import { newestProbSevere } from "./prob-severe";

/**
 * Asks the rule (lib/tvs-rule) about every rotation of a storm list and marks those whose triangle may be small. Here is
 * only what it needs to know: the storms' ways, the radars, the Tornado Warnings and NOAA's ProbSevere. Whatever of that
 * isn't here leaves the triangles as large as ever. The storm list never waits for any of it (feeds/tvs-look).
 */

/** A list older than this doesn't say what holds now (as for /api/storm-eta). */
const OLD_MS = 5 * 60_000;
/** The warnings and reports aren't waited for longer than this. */
const WARNINGS_MS = 3_000;
/** The tested radars are those of the 48 states. */
const ELSEWHERE = new Set(["AK", "HI", "PR", "GU"]);

const middle = (sorted: readonly number[]) => (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2;
/** The middle direction and the middle speed. Directions are counted from their mean, or 359° and 1° would make 180°. */
export function middleMotion(all: readonly Motion[]): Motion | null {
  if (!all.length) return null;
  const rad = Math.PI / 180;
  const mean = Math.atan2(all.reduce((n, m) => n + Math.sin(m.fromDeg * rad), 0), all.reduce((n, m) => n + Math.cos(m.fromDeg * rad), 0)) / rad;
  const turn = all.map((m) => ((((m.fromDeg - mean + 180) % 360) + 360) % 360) - 180).sort((a, b) => a - b);
  return { fromDeg: (((mean + middle(turn)) % 360) + 360) % 360, speedKt: middle(all.map((m) => m.speedKt).sort((a, b) => a - b)) };
}

/** The rotations as the rule wants them: a storm too new to have a way of its own gets the middle one of its radar's. */
export function rotationsOf(cells: readonly StormCell[]): RuleTvs[] {
  return cells.flatMap((c) =>
    c.tvs
      ? [{ id: c.id, kind: c.tvs, lat: c.lat, lon: c.lon, scan: Date.parse(c.time), radar: c.radar, rangeKm: c.rangeKm ?? null, motion: c.motion ?? middleMotion(cells.flatMap((o) => (o.radar === c.radar && o.motion ? [o.motion] : []))) }]
      : [],
  );
}

/** The newest scan of every radar of the 48 states in the list. */
export function scansOf(cells: readonly StormCell[]): RadarScan[] {
  const newest = new Map<string, number>();
  for (const c of cells) newest.set(c.radar, Math.max(newest.get(c.radar) ?? 0, Date.parse(c.time)));
  return [...newest].flatMap(([radar, scan]) => {
    const site = radarSite(radar);
    return site && !ELSEWHERE.has(site.state) ? [{ radar, lat: site.lat, lon: site.lon, scan }] : [];
  });
}

type Warned = (at: LatLon) => boolean | null;
const nobodyKnows: Warned = () => null;

/** Whether the country's list can say that no warning speaks of a tornado: it's the weather service's own, recent, and all of it could be read and drawn. */
const says = (l: AlertsResponse, now: number) => now - Date.parse(l.updated) <= OLD_MS && !l.old && !l.from && !l.unread && !l.noOutline?.some(speaksOfTornado);

/**
 * Where the rotations are now beside which somebody saw a tornado or a funnel cloud. The rule doesn't know of reports; one
 * counts here as a warning does, so its triangle is large, and stays so.
 */
async function reported(tvs: readonly RuleTvs[], now: number): Promise<LatLon[]> {
  const { reports } = await stormReportsFeed.load(new URLSearchParams({ hours: String(LSR_HOURS) }));
  const seen = reports.filter((r) => (r.kind === "tornado" || r.kind === "funnel") && Math.abs(now - Date.parse(r.time)) <= REPORT_MS);
  const near = (x: RuleTvs, at: number, r: LatLon) => haversineKm(moved(x, x.motion, at - x.scan), r) <= REPORT_KM;
  return tvs.filter((x) => seen.some((r) => near(x, now, r) || near(x, x.scan, r) || near(x, Date.parse(r.time), r))).map((x) => moved(x, x.motion, now - x.scan));
}

/** The warnings in effect that speak of a tornado, near the border Canada's too, and the reports. */
async function tornadoWarnings(tvs: readonly RuleTvs[], now: number): Promise<Warned> {
  const border = tvs.some((x) => nearCanada(moved(x, x.motion, now - x.scan)));
  const [spots, us, canada] = await Promise.all([reported(tvs, now), national(), border ? hazardsFeed.load(new URLSearchParams("sources=eccc")).catch(() => null) : null]);
  if (!says(us, now)) return nobodyKnows;
  const holds = (a: WeatherAlert) => speaksOfTornado(a) && !(Date.parse(a.ends ?? a.expires) <= now);
  const areas = [...us.alerts, ...(canada?.alerts ?? [])].filter(holds);
  return (at) => spots.some((p) => haversineKm(p, at) < 0.1) || areas.some((a) => geometryContains(a.geometry, at)) || (nearCanada(at) && !(canada && !canada.failed.length && !canada.unsure) ? null : false);
}

async function inTime(warned: Promise<Warned>): Promise<Warned> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Warned>((done) => (timer = setTimeout(() => done(nobodyKnows), WARNINGS_MS)));
  return Promise.race([warned.catch(() => nobodyKnows), late]).finally(() => clearTimeout(timer));
}

/** What was decided, for half an hour. One per server process: Next.js has this module more than once. Null: just started. */
const g = globalThis as typeof globalThis & { __stormcentralTvs?: { held: Held[] | null } };
const s = (g.__stormcentralTvs ??= { held: null });
/** As after a restart, or as if nothing had been on the list so far. For tests. */
export const forget = (held: Held[] | null = null) => void (s.held = held);

/** The ids of the rotations whose triangle may be small. */
export async function judge(cells: readonly StormCell[]): Promise<ReadonlySet<string>> {
  // One moment for all of it: while NOAA is slow a fast storm goes on, and wouldn't be found any more where it was reported.
  const now = trueNow();
  const tvs = rotationsOf(cells);
  // Nothing to ask about, or everything stays large anyway: then nobody is asked.
  const ask = s.held && tvs.some((x) => x.kind === "TVS");
  const [prob, warned] = ask ? await Promise.all([newestProbSevere(now), inTime(tornadoWarnings(tvs, now))]) : [null, nobodyKnows];
  const { answers, held } = decide(tvs, { now, scans: scansOf(cells), warned, file: prob?.json, fileTime: prob?.time ?? null }, s.held);
  s.held = held;
  return new Set(answers.flatMap((a) => (a.lighter ? [a.id] : [])));
}
