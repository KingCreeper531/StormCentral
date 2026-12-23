/**
 * The info checker: whether a spotter's report fits what the radar, the warnings, the lightning data, the weather
 * stations and other spotters say about the same place at the same time. Pure: the server gathers the evidence
 * (server/report-check.ts), the card puts the result in words.
 *
 * It is made to be fair rather than strict. Radar sees storms high up and some minutes late; hail falls and wind
 * blows miles away from a storm's core; a spotter often stands miles from the tornado they report; floods outlast
 * the rain. So the distances are generous, anything unsure is "unconfirmed", and "misfit" takes good, recent radar
 * cover with nothing on it for a long way around.
 */
import type { Category } from "./community";
import type { StormCell } from "./feeds/storm-cells";
import { cellHeading, MESO_RANK } from "./feeds/storm-parse";
import type { StormReport, StormReportKind } from "./feeds/storm-reports";
import { bearingDeg, destination, distanceToGeometryKm, haversineKm, type LatLon, type PolygonalGeometry } from "./geo";
import { NWS_KINDS } from "./nws-match";

const MIN = 60_000;

/** `fits`: something backs it up. `unconfirmed`: nothing does, or nothing could. `misfit`: the radar rules it out as far as a radar can. */
export type CheckLevel = "fits" | "unconfirmed" | "misfit";
/** What backs a report up, strongest first: the label goes by the first one there is. */
export const BASES = ["official", "lightning", "radar", "warning", "station", "people"] as const;
export type CheckBasis = (typeof BASES)[number];

/** One thing found, as numbers: the card says it in the reader's language and units. `deg` is the way from the report. */
export type CheckReason =
  | { kind: "rotation" | "hail" | "storm" | "rain" | "echo"; km: number; deg: number; at: number; inches?: number }
  | { kind: "official"; type: StormReportKind; km: number; deg: number; at: number }
  | { kind: "warning"; event: string; km: number }
  | { kind: "lightning"; km: number }
  | { kind: "cold" | "snowfall" | "gust" | "warm"; km: number; tempC?: number; gustMs?: number }
  | { kind: "people"; n: number; km: number }
  /** Why it doesn't fit: nothing within this far. */
  | { kind: "no-storm" | "no-rain"; km: number }
  /** Why it can't be told: the radar is far off, there is no recent data, or it simply shows nothing. */
  | { kind: "far-radar"; km: number }
  | { kind: "no-data" }
  | { kind: "not-seen" }
  /** It didn't fit, and then a person confirmed it. */
  | { kind: "cleared" };

export interface ReportCheck {
  level: CheckLevel;
  reasons: CheckReason[];
}

const BASIS_OF: Partial<Record<CheckReason["kind"], CheckBasis>> = {
  official: "official",
  rotation: "radar",
  hail: "radar",
  storm: "radar",
  rain: "radar",
  echo: "radar",
  warning: "warning",
  lightning: "lightning",
  snowfall: "station",
  gust: "station",
  people: "people",
};

export function basisOf(check: ReportCheck): CheckBasis | null {
  if (check.level !== "fits") return null;
  const found = new Set(check.reasons.map((r) => BASIS_OF[r.kind]));
  return BASES.find((b) => found.has(b)) ?? null;
}

/** Kinds there is something to check with. A sky photo, an observation and fog get no label at all. */
export const CHECKABLE: ReadonlySet<string> = new Set<Category>(["tornado", "hail", "wind", "flooding", "rain", "snow", "lightning"]);
/** A report is looked at again as new scans come in, for this long. */
export const RECHECK_FOR_MS = 90 * MIN;
/** "Not confirmed yet" stops being news after a day. */
export const UNCONFIRMED_FOR_MS = 24 * 60 * MIN;

/** The radar mosaic around a place: dBZ by row from the north-west corner, -99 where there is no echo. */
export interface EchoField {
  at: number;
  radiusKm: number;
  size: number;
  dbz: Int8Array;
}

export interface Station extends LatLon {
  at: number;
  tempC: number | null;
  gustMs: number | null;
  /** Reports snow, sleet or freezing rain. */
  wintry: boolean;
}

export interface CheckedReport extends LatLon {
  category: string;
  /** When it was posted, epoch ms. */
  at: number;
  /** What it says, to tell a report about earlier from one about now. */
  body?: string;
}

/** Everything there was to go by. Null: it couldn't be had, which never counts against a report. */
export interface Evidence {
  cells: readonly StormCell[] | null;
  echo: EchoField | null;
  /** The mosaic one and two hours before: hail told about late must not look made up. */
  earlier?: readonly EchoField[] | null;
  /** Warnings with a shape near the place, or covering it without one (`geometry` null). Times in epoch ms. */
  alerts: readonly { event: string; geometry: PolygonalGeometry | null; from: number; to: number }[] | null;
  officials: readonly StormReport[] | null;
  /** The nearest strike of the last 15 minutes: null when there is none within reach, undefined when unknown. */
  lightningKm?: number | null;
  stations: readonly Station[] | null;
  /** The forecast's temperature when it was posted. */
  modelTempC?: number | null;
  /** Reports of the same kind by other people whose accounts aren't new, one per person. */
  people: readonly { lat: number; lon: number; at: number }[];
  /** Distances to the nearest and second nearest weather radars. */
  radarKm: readonly [number, number];
}

/** Spotters report a tornado from where they stand, and radar places the rotation, not the funnel. */
const ROTATION_KM = 25;
/** Hail blows out of the storm, and the storm moves on. */
const HAIL_KM = 20;
/** Outflow does damage well ahead of the rain. */
const WIND_KM = 40;
const LIGHTNING_KM = 40;
/** "Nothing for a long way around". */
export const WIDE_KM = 100;
const WIDE_RAIN_KM = 60;
/** An echo from here up might be a storm, however weak: "no storm" means nothing stronger than light rain anywhere around. */
const STORM_DBZ = 25;
/** No snow falls or lies where even the coolest station within WIDE_KM is this warm (68 °F). */
const TOO_WARM_C = 20;

/** Says it was earlier: such a report is never held against the radar of now. */
const EARLIER = /\b(yesterday|last (?:night|evening|week)|earlier|this morning|\d+ ?(?:h|hrs?|hours?) ago|(?:an|one|two|three|few) hours? ago|ayer|anoche|esta mañana|hace (?:una|dos|tres|unas|\d+) horas?|m[aá]s temprano)(?![\p{L}\p{N}])/iu;
export const saysEarlier = (body: string | undefined) => !!body && EARLIER.test(body);

/** The closest a storm came to a place between two times, going by its last scan and its motion. Null when that scan is from another time altogether. */
export function closestPass(c: StormCell, p: LatLon, from: number, to: number): { km: number; deg: number } | null {
  const scan = Date.parse(c.time);
  if (!Number.isFinite(scan) || scan < from - 30 * MIN || scan > to + 40 * MIN) return null;
  const speed = c.motion && c.motion.speedKt >= 1 ? (c.motion.speedKt * 1.852) / 60 : 0;
  let best = { km: Infinity, deg: 0 };
  // Every 5 minutes is close enough: a fast storm covers 8 km in that.
  for (let t = from; t <= to; t += 5 * MIN) {
    const at = speed ? destination(c, cellHeading(c.motion!), (speed * (t - scan)) / MIN) : c;
    const km = haversineKm(p, at);
    if (km < best.km) best = { km, deg: bearingDeg(p, at) };
  }
  return best;
}

/** The nearest echo at least this strong, or null. */
export function nearestEcho(f: EchoField, minDbz: number): { km: number; deg: number } | null {
  const kmPerPx = (2 * f.radiusKm) / f.size;
  let best = Infinity;
  let deg = 0;
  for (let y = 0; y < f.size; y++) {
    for (let x = 0; x < f.size; x++) {
      if (f.dbz[y * f.size + x]! < minDbz) continue;
      const dx = (x + 0.5 - f.size / 2) * kmPerPx;
      const dy = (f.size / 2 - y - 0.5) * kmPerPx;
      const km = Math.hypot(dx, dy);
      if (km < best) {
        best = km;
        deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      }
    }
  }
  return best <= f.radiusKm ? { km: best, deg } : null;
}

const WARNINGS: Partial<Record<Category, RegExp>> = {
  tornado: /^tornado warning$|^tornado emergency$/i,
  hail: /^severe thunderstorm warning$|^tornado warning$/i,
  wind: /severe thunderstorm warning|tornado warning|high wind|wind advisory|extreme wind|dust storm|hurricane|tropical storm|blizzard/i,
  flooding: /flood/i,
  rain: /flood/i,
  snow: /winter|snow|ice storm|blizzard|freezing|sleet/i,
  lightning: /^severe thunderstorm warning$|^tornado warning$/i,
};
/** Watches and outlooks cover whole states and say nothing about one place. */
const NOT_NOW = /\bwatch\b|outlook|statement/i;

const round1 = (v: number) => Math.round(v * 10) / 10;
const place = (r: { km: number; deg: number }) => ({ km: round1(r.km), deg: Math.round(r.deg) });
const nearest = <T extends { km: number }>(list: T[]): T | undefined => list.sort((a, b) => a.km - b.km)[0];

export function checkReport(r: CheckedReport, e: Evidence): ReportCheck | null {
  if (!CHECKABLE.has(r.category)) return null;
  const category = r.category as Category;
  const from = r.at - 25 * MIN;
  const to = r.at + 5 * MIN;
  const reasons: CheckReason[] = [];

  // Official reports: the matcher that marks "Confirmed by NWS" is stricter and runs by itself; this one says there is one near.
  const kinds = NWS_KINDS[category];
  // "The roof came off two hours ago": the NWS's report is as old as the storm, not as the post.
  const back = saysEarlier(r.body) ? 12 * 60 * MIN : 60 * MIN;
  const official = nearest(
    (e.officials ?? [])
      .filter((o) => kinds?.includes(o.kind) && Date.parse(o.time) > r.at - back && Date.parse(o.time) < r.at + 45 * MIN)
      .map((o) => ({ o, km: haversineKm(r, o) }))
      .filter((o) => o.km <= 25),
  );
  if (official) reasons.push({ kind: "official", type: official.o.kind, ...place({ km: official.km, deg: bearingDeg(r, official.o) }), at: Date.parse(official.o.time) });

  // Storms as the radars track them.
  const passes = (e.cells ?? []).flatMap((c) => {
    const pass = closestPass(c, r, from, to);
    return pass ? [{ c, ...pass }] : [];
  });
  const cell = (km: number, is: (c: StormCell) => boolean) => nearest(passes.filter((p) => p.km <= km && is(p.c)));
  const rotation = category === "tornado" ? cell(ROTATION_KM, (c) => !!c.tvs || (c.meso ?? 0) >= MESO_RANK) : undefined;
  const hail = category === "hail" ? cell(HAIL_KM, (c) => (c.maxHailIn ?? 0) >= 0.5 || (c.severeHailProb ?? 0) >= 20 || (c.hailProb ?? 0) >= 50) : undefined;
  const strong =
    category === "hail"
      ? cell(HAIL_KM, (c) => (c.maxDbz ?? 0) >= 55)
      : category === "wind"
        ? cell(WIND_KM, (c) => (c.maxDbz ?? 0) >= 45)
        : category === "lightning"
          ? cell(HAIL_KM, (c) => (c.maxDbz ?? 0) >= 45 && (c.topKft ?? 0) >= 20)
          : undefined;
  if (rotation) reasons.push({ kind: "rotation", ...place(rotation), at: Date.parse(rotation.c.time) });
  if (hail) reasons.push({ kind: "hail", ...place(hail), at: Date.parse(hail.c.time), ...(hail.c.maxHailIn ? { inches: hail.c.maxHailIn } : {}) });
  else if (strong) reasons.push({ kind: "storm", ...place(strong), at: Date.parse(strong.c.time) });

  // Rain and snow as the radar mosaic shows them where the report stands.
  const echo = e.echo && Math.abs(e.echo.at - r.at) <= 20 * MIN ? e.echo : null;
  const stations = (e.stations ?? []).filter((s) => Math.abs(s.at - r.at) <= 90 * MIN).map((s) => ({ ...s, km: haversineKm(r, s) }));
  if (echo) {
    const near = (dbz: number, km: number) => {
      const found = nearestEcho(echo, dbz);
      return found && found.km <= km ? found : null;
    };
    const rain = category === "rain" ? near(35, 12) : category === "flooding" ? near(40, 20) : null;
    if (rain) reasons.push({ kind: "rain", ...place(rain), at: echo.at });
    if (category === "snow") {
      const cold = nearest(stations.filter((s) => s.km <= 60 && s.tempC != null && s.tempC <= 3.5));
      const seen = near(5, 15);
      if (seen && (cold || (e.modelTempC != null && e.modelTempC <= 2))) {
        reasons.push({ kind: "echo", ...place(seen), at: echo.at });
        if (cold) reasons.push({ kind: "cold", km: round1(cold.km), tempC: cold.tempC! });
      }
    }
  }

  if (category === "snow") {
    const wintry = nearest(stations.filter((s) => s.km <= 40 && s.wintry));
    if (wintry) reasons.push({ kind: "snowfall", km: round1(wintry.km) });
  }
  if (category === "wind") {
    const gusty = nearest(stations.filter((s) => s.km <= 40 && (s.gustMs ?? 0) >= 18));
    if (gusty) reasons.push({ kind: "gust", km: round1(gusty.km), gustMs: gusty.gustMs! });
  }
  if (category === "lightning" && e.lightningKm != null && e.lightningKm <= LIGHTNING_KM) reasons.push({ kind: "lightning", km: round1(e.lightningKm) });

  // Warnings for that very thing, over the place or right beside it.
  const about = WARNINGS[category];
  const covering = nearest(
    (e.alerts ?? [])
      .filter((a) => about?.test(a.event) && !NOT_NOW.test(a.event) && a.from <= r.at + 40 * MIN && a.to >= r.at - 15 * MIN)
      .map((a) => ({ event: a.event, km: a.geometry ? distanceToGeometryKm(a.geometry, r) : 0 }))
      .filter((a) => a.km <= 8),
  );
  if (covering) reasons.push({ kind: "warning", event: covering.event, km: round1(covering.km) });

  // Two others, so one person's second account isn't enough.
  const others = e.people.map((p) => ({ ...p, km: haversineKm(r, p) })).filter((p) => p.km <= 25 && Math.abs(p.at - r.at) <= 45 * MIN);
  if (others.length >= 2) reasons.push({ kind: "people", n: others.length, km: round1(Math.max(...others.map((p) => p.km))) });

  if (reasons.length) return { level: "fits", reasons };
  return against(r, e, category, passes, echo, stations);
}

/** Nothing backs it up: is that because there is plainly nothing there, or because it can't be told? */
function against(r: CheckedReport, e: Evidence, category: Category, passes: { km: number }[], echo: EchoField | null, stations: { km: number; tempC: number | null }[]): ReportCheck {
  const unsure = (reason: CheckReason): ReportCheck => ({ level: "unconfirmed", reasons: [reason] });
  const doubt = e.people.length > 0 || saysEarlier(r.body);

  if (category === "snow") {
    const temps = stations.flatMap((s) => (s.km <= WIDE_KM && s.tempC != null ? [{ km: s.km, tempC: s.tempC }] : []));
    const coolest = [...temps].sort((a, b) => a.tempC - b.tempC || a.km - b.km)[0];
    // One station can be broken: two have to say so, or one and the forecast.
    const enough = temps.length >= 2 || (temps.length === 1 && (e.modelTempC ?? -99) >= TOO_WARM_C - 2);
    // Hail lying deep looks like snow.
    const storm = passes.some((p) => p.km <= WIDE_KM);
    if (coolest && enough && coolest.tempC >= TOO_WARM_C && !storm && !doubt) return { level: "misfit", reasons: [{ kind: "warm", km: round1(coolest.km), tempC: coolest.tempC }] };
    return unsure({ kind: temps.length || echo ? "not-seen" : "no-data" });
  }

  const [first, second] = e.radarKm;
  if (first > 150) return unsure({ kind: "far-radar", km: Math.round(first) });
  if (!e.cells || (!echo && (category === "rain" || category === "flooding"))) return unsure({ kind: "no-data" });
  if (category !== "tornado" && category !== "hail" && category !== "rain") return unsure({ kind: "not-seen" });

  // Both radars near: with one of them down for repairs, the other still sees any real storm.
  const covered = first <= 140 && second <= 250;
  const fields = echo && Math.abs(echo.at - r.at) <= 15 * MIN && e.earlier?.length ? [echo, ...e.earlier] : null;
  const near = (p: { km: number } | null) => !!p && p.km <= WIDE_KM;
  const warned = !e.alerts || e.alerts.some((a) => /tornado|thunderstorm|flood/i.test(a.event) && (!a.geometry || distanceToGeometryKm(a.geometry, r) <= WIDE_KM));
  // Any storm, or official report of one, within a day and the wide distance.
  const stormy = !e.officials || e.officials.some((o) => haversineKm(r, o) <= WIDE_KM && (o.kind === "tornado" || o.kind === "funnel" || o.kind === "hail" || o.kind === "wind" || o.kind === "wind-damage"));
  if (!covered || !fields || warned || stormy || doubt || passes.some(near)) return unsure({ kind: "not-seen" });
  if (category === "rain") {
    const any = fields.map((f) => nearestEcho(f, 5)).some((p) => p && p.km <= WIDE_RAIN_KM);
    return any ? unsure({ kind: "not-seen" }) : { level: "misfit", reasons: [{ kind: "no-rain", km: WIDE_RAIN_KM }] };
  }
  if (fields.some((f) => near(nearestEcho(f, STORM_DBZ)))) return unsure({ kind: "not-seen" });
  return { level: "misfit", reasons: [{ kind: "no-storm", km: WIDE_KM }] };
}

/** What stands after looking again: once something backed a report up, that stays; a person's word stays too. */
export function settle(before: ReportCheck | null, now: ReportCheck): ReportCheck {
  if (before?.level === "fits") return before;
  if (now.level === "misfit" && before?.reasons.some((r) => r.kind === "cleared")) return before;
  return now;
}

/** After a person confirmed a report that didn't fit. */
export const clear = (check: ReportCheck): ReportCheck =>
  check.level !== "misfit" ? check : { level: "unconfirmed", reasons: [...check.reasons, { kind: "cleared" }] };

const KINDS = new Set(["rotation", "hail", "storm", "rain", "echo", "official", "warning", "lightning", "cold", "snowfall", "gust", "warm", "people", "no-storm", "no-rain", "far-radar", "no-data", "not-seen", "cleared"]);

/** A stored check, or null when missing or malformed. */
export function parseCheck(level: string | null | undefined, reasons: string | null | undefined): ReportCheck | null {
  if (level !== "fits" && level !== "unconfirmed" && level !== "misfit") return null;
  try {
    const list = JSON.parse(reasons ?? "[]") as unknown;
    if (!Array.isArray(list)) return null;
    return { level, reasons: list.filter((r): r is CheckReason => !!r && typeof r === "object" && KINDS.has((r as { kind?: string }).kind ?? "")) };
  } catch {
    return null;
  }
}

/** A report this young may not have been looked at yet. */
export const CHECKING_MS = 20_000;

/**
 * Whether people nearby may be told about a report by a notification: not about one that doesn't fit, and not in the
 * seconds before it has been looked at. A tornado never waits for that.
 */
export function mayAlert(p: { category: string; createdAt: number; check?: ReportCheck | null }, now: number): boolean {
  if (p.check) return p.check.level !== "misfit";
  return p.category === "tornado" || !CHECKABLE.has(p.category) || now - p.createdAt > CHECKING_MS;
}

/** A tornado nobody and nothing backs up yet: people are told at once, and told that. */
export const unconfirmedTornado = (p: { category: string; verifications: number; nws: unknown; check?: ReportCheck | null }) =>
  p.category === "tornado" && p.check?.level !== "fits" && !p.nws && !p.verifications;
