/**
 * Pure parsers and helpers for the official storm feeds (no I/O; unit-tested
 * with fixtures in storm-parse.test.ts):
 *
 * - Iowa Environmental Mesonet (IEM) Local Storm Report GeoJSON → `StormReport[]`
 * - IEM NEXRAD storm-attribute GeoJSON → `StormCell[]`
 *
 * What a cell means is in cell-track.ts, a report's words in report-words.ts:
 * pages need those, and none of this. Like parse.ts, everything is tolerant:
 * property names in either case, numbers sent as strings, "NONE" / "" / null /
 * negative sentinels read as missing, and junk rows are skipped rather than
 * failing the whole feed.
 */
import type { LatLon } from "../geo";
import { MESO_RANK } from "./cell-track";
import { cellSeverity } from "./cell-path";
import type { StormCell } from "./storm-cells";
import type { StormReport, StormReportKind } from "./storm-reports";

// ─── Tolerant field readers ─────────────────────────────────────────────────

type Props = Record<string, unknown>;

/** Property bag with lower-cased keys (IEM has served both cases). The first non-empty value wins. */
function props(v: unknown): Props {
  const out: Props = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, val] of Object.entries(v as Props)) {
    const key = k.toLowerCase();
    if (out[key] == null || out[key] === "") out[key] = val;
  }
  return out;
}

/** First present, non-empty value among `keys`. */
function pick(p: Props, ...keys: string[]): unknown {
  for (const k of keys) {
    const v = p[k];
    if (v != null && v !== "") return v;
  }
  return undefined;
}

const NULLISH = new Set(["NONE", "NULL", "NAN", "N/A"]);

/** Trimmed string, or null when empty / "NONE". Finite numbers are stringified. */
function str(v: unknown): string | null {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/\s+/g, " ");
  return s && !NULLISH.has(s.toUpperCase()) ? s : null;
}

/** A finite number from a number or numeric string; null otherwise (never 0 for "" or null). */
export function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Non-negative attribute: IEM marks missing values with negative sentinels (-1, -99, -999). */
function attr(v: unknown): number | null {
  const n = num(v);
  return n != null && n >= 0 ? n : null;
}

/** A percentage, 0–100. */
function pct(v: unknown): number | null {
  const n = attr(v);
  return n != null && n <= 100 ? n : null;
}

/**
 * IEM timestamps → ISO (UTC). Accepts "2026-10-07T21:12:00Z", "2026-10-07 21:12",
 * "2026-10-07T21:12:00+00", "202610072112" and epoch seconds or milliseconds.
 * Zone-less times are UTC (IEM's `valid` is always UTC).
 */
export function iemTime(v: unknown): string | null {
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v <= 0) return null;
    return new Date(v > 1e11 ? v : v * 1000).toISOString();
  }
  if (typeof v !== "string") return null;
  let s = v.trim();
  if (!s) return null;
  const compact = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?$/.exec(s);
  if (compact) {
    const [, y, mo, d, h, mi, sec] = compact;
    s = `${y}-${mo}-${d}T${h}:${mi}:${sec ?? "00"}Z`;
  } else {
    s = s.replace(" ", "T").replace(/(T\d\d:\d\d(?::\d\d(?:\.\d+)?)?[+-]\d\d)$/, "$1:00");
    if (!/(Z|[+-]\d\d:?\d\d)$/i.test(s)) s += "Z";
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** GeoJSON Point coordinates, falling back to lat/lon properties. Null Island counts as missing. */
function pointOf(f: { geometry?: unknown }, p: Props): LatLon | null {
  const g = f.geometry as { type?: unknown; coordinates?: unknown } | null | undefined;
  let lat: number | null = null;
  let lon: number | null = null;
  if (g && (g.type === undefined || g.type === "Point") && Array.isArray(g.coordinates)) {
    lon = num(g.coordinates[0]);
    lat = num(g.coordinates[1]);
  }
  if (lat == null || lon == null) {
    lat = num(pick(p, "lat", "latitude"));
    lon = num(pick(p, "lon", "lng", "long", "longitude"));
  }
  if (lat == null || lon == null || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null;
  return { lat, lon };
}

function featuresOf(raw: unknown): Record<string, unknown>[] {
  const features = (raw as { features?: unknown } | null | undefined)?.features;
  if (!Array.isArray(features)) return [];
  return features.filter((f): f is Record<string, unknown> => !!f && typeof f === "object");
}

// ─── Local storm reports (IEM LSR GeoJSON) ──────────────────────────────────

/**
 * Report kind from the NWS type text. Order matters: "FUNNEL" before
 * "TORNADO", winter types before "RAIN" (freezing rain is winter weather) and
 * "WIND CHILL" is a temperature report, not wind. Waterspouts count as
 * tornadoes (a tornado over water); the type text still says "Waterspout".
 */
const KIND_RULES: [RegExp, StormReportKind][] = [
  [/FUNNEL|WALL CLOUD/, "funnel"],
  [/TORNADO|LAND ?SPOUT|WATER ?SPOUT/, "tornado"],
  [/HAIL/, "hail"],
  [/CHILL/, "other"],
  [/\b(WND|WIND|TSTM) ?(DMG|DAMAGE)\b|DOWNBURST|MICROBURST/, "wind-damage"],
  [/\bWND\b|WIND|GUST/, "wind"],
  [/FLOOD|DEBRIS FLOW|STORM SURGE|SEICHE/, "flood"],
  [/SNOW|SLEET|BLIZZARD|FREEZING|\bICE\b/, "snow"],
  [/RAIN/, "rain"],
];

/**
 * IEM's one-letter LSR type codes, used only when `typetext` is missing.
 * Best effort: these are the long-standing, common codes.
 */
const TYPE_CODES: Record<string, [text: string, kind: StormReportKind]> = {
  T: ["TORNADO", "tornado"],
  C: ["FUNNEL CLOUD", "funnel"],
  W: ["WATERSPOUT", "tornado"],
  H: ["HAIL", "hail"],
  G: ["TSTM WND GST", "wind"],
  D: ["TSTM WND DMG", "wind-damage"],
  M: ["MARINE TSTM WIND", "wind"],
  N: ["NON-TSTM WND GST", "wind"],
  O: ["NON-TSTM WND DMG", "wind-damage"],
  F: ["FLASH FLOOD", "flood"],
  E: ["FLOOD", "flood"],
  R: ["HEAVY RAIN", "rain"],
  S: ["SNOW", "snow"],
  Z: ["BLIZZARD", "snow"],
};

export function lsrKind(typeText: string | null | undefined, code?: string | null): StormReportKind {
  const t = (typeText ?? "").toUpperCase();
  if (t) for (const [re, kind] of KIND_RULES) if (re.test(t)) return kind;
  if (!t && code) return TYPE_CODES[code.toUpperCase()]?.[1] ?? "other";
  return "other";
}


/**
 * LSR magnitude: a number, or text such as "1.75", "E61 MPH", "M1.00 INCH" or
 * "EF2". Zero, negative and trace ("T") magnitudes read as missing.
 */
export function parseMagnitude(v: unknown): { value: number | null; qualifier: string | null; unit: string | null } {
  const none = { value: null, qualifier: null, unit: null };
  if (typeof v === "number") return { ...none, value: Number.isFinite(v) && v > 0 ? v : null };
  const s = str(v)?.toUpperCase();
  if (!s) return none;
  const rating = /^(E?F)\s*(\d)$/.exec(s);
  if (rating) return { value: Number(rating[2]), qualifier: null, unit: "EF" };
  const m = /^([EMU])?\s*(\d+(?:\.\d*)?|\.\d+)\s*([A-Z/]+(?: [A-Z/]+)*)?$/.exec(s);
  if (!m) return none;
  const value = Number(m[2]);
  return { value: Number.isFinite(value) && value > 0 ? value : null, qualifier: m[1] ?? null, unit: m[3] ?? null };
}

/** Stable id: minute of observation, position and type, so re-sent reports collapse. */
function reportId(time: string, p: LatLon, typeText: string) {
  const minute = time.slice(0, 16).replace(/[-:T]/g, "");
  const type = typeText.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${minute}_${p.lat.toFixed(3)}_${p.lon.toFixed(3)}_${type}`;
}

/** Beyond these an amount is a typo, such as a 59 mph gust filed as 59 inches of rain: more than the US has measured in a day (hail and gusts: ever). */
const MOST: Partial<Record<StormReportKind, number>> = { hail: 8, rain: 50, snow: 100, wind: 231 };

/** A report with the bulletin it came in: "202405070253-KOUN-NWUS54-LSROUN", the time first. */
interface Filed {
  report: StormReport;
  bulletin: string;
}

/** "Corrects time of previous hail report from Colon. ..." → what's corrected, the kind it was, and the text from the place on. */
const CORRECTS = /\bcorrect(?:s|ed|ion)?\b([^.]*?)\bprevious\s+(?:(.*?)\s+)?reports?\s+from\s+(.+)$/i;
/** IEM cuts a place's name here. */
const CUT = 22;
const H = 3_600_000;

/** Whether a remark that goes on with `text` means `place`: "PARIS" isn't "PARIS LANDING". */
function names(text: string, place: string): boolean {
  const name = place.toUpperCase();
  if (!name || !text.toUpperCase().startsWith(name)) return false;
  return name.length >= CUT || /^\s*(?:$|[^\w\s]|(?:to|at)\b)/i.test(text.slice(name.length));
}

/**
 * Leaves out the reports an office has corrected since: its correction is a report of its own, and IEM keeps both. A
 * tornado that turned out to be wind would stay a tornado. Only the one that's meant goes: same office, kind and place,
 * filed before, and at the same time or, without one, the only one within 6 hours (a day when the time or date was wrong).
 */
function withoutCorrected(filed: Filed[]): StormReport[] {
  const gone = new Set<StormReport>();
  const office = (f: Filed) => f.report.wfo ?? f.bulletin.slice(13, 17);
  const byOffice = new Map<string, Filed[]>();
  for (const f of filed) {
    const its = byOffice.get(office(f));
    if (its) its.push(f);
    else byOffice.set(office(f), [f]);
  }
  // In the order they were filed: a correction can be corrected too.
  for (const f of [...filed].sort((a, b) => a.bulletin.localeCompare(b.bulletin))) {
    const said = f.bulletin && CORRECTS.exec(f.report.remark ?? "");
    if (!said) continue;
    const [, what = "", kind, from = ""] = said;
    const type = kind?.toUpperCase() ?? f.report.typeText;
    const at = Date.parse(f.report.time);
    const apart = (o: Filed) => Math.abs(Date.parse(o.report.time) - at);
    const within = (/time|date/i.test(what) ? 24 : 6) * H;
    const meant = byOffice.get(office(f))!.filter((o) => o.bulletin && o.bulletin < f.bulletin && !gone.has(o.report) && o.report.typeText === type && apart(o) <= within && names(from, o.report.place));
    const same = meant.filter((o) => apart(o) === 0);
    for (const o of same.length ? same : meant.length === 1 ? meant : []) gone.add(o.report);
  }
  return filed.map((f) => f.report).filter((r) => !gone.has(r));
}

/**
 * IEM LSR GeoJSON → reports, newest first. Rows without a position, time or
 * type are skipped; duplicates (summary LSRs repeat earlier reports) collapse
 * onto one id, the one filed last; and corrected ones are left out.
 */
export function parseLsrGeoJson(raw: unknown): StormReport[] {
  const byId = new Map<string, Filed>();
  for (const f of featuresOf(raw)) {
    const p = props(f.properties);
    const pos = pointOf(f, p);
    const time = iemTime(pick(p, "valid", "utc_valid", "utcvalid", "valid_utc", "time"));
    if (!pos || !time) continue;

    // `type` is IEM's one-letter code; tolerate the full text there too.
    const rawCode = str(pick(p, "typecode", "type_code", "type"));
    const code = rawCode && rawCode.length <= 2 ? rawCode.toUpperCase() : null;
    const typeText = (str(pick(p, "typetext", "type_text", "event")) ?? (rawCode && !code ? rawCode : null) ?? (code ? TYPE_CODES[code]?.[0] : null))?.toUpperCase();
    if (!typeText) continue;
    const kind = lsrKind(typeText, code);

    const mag = parseMagnitude(pick(p, "magnitude", "mag"));
    if (mag.value != null && mag.value > (MOST[kind] ?? Infinity)) mag.value = null;
    const unit = str(pick(p, "unit", "units"))?.toUpperCase() ?? mag.unit ?? (kind === "hail" ? "INCH" : null);
    const qualifier = (str(pick(p, "qualifier", "qualify", "qual")) ?? mag.qualifier)?.charAt(0).toUpperCase() ?? null;

    const report: StormReport = {
      id: reportId(time, pos, typeText),
      time,
      kind,
      typeText,
      magnitude: mag.value,
      unit: mag.value != null ? unit : null,
      // The qualifier describes the magnitude; without one it means nothing.
      measured: mag.value == null ? null : qualifier === "M" ? true : qualifier === "E" ? false : null,
      place: str(pick(p, "city", "place", "location")) ?? "",
      county: str(pick(p, "county")),
      state: str(pick(p, "state", "st"))?.toUpperCase() ?? null,
      source: str(pick(p, "source")),
      remark: str(pick(p, "remark", "remarks", "comments")),
      wfo: str(pick(p, "wfo"))?.toUpperCase() ?? null,
      lat: pos.lat,
      lon: pos.lon,
    };
    const bulletin = str(pick(p, "product_id")) ?? "";
    const other = byId.get(report.id);
    if (!other || other.bulletin < bulletin) byId.set(report.id, { report, bulletin });
  }
  // ISO strings from toISOString() sort chronologically.
  return withoutCorrected([...byId.values()]).sort((a, b) => b.time.localeCompare(a.time) || a.id.localeCompare(b.id));
}

/** `hours` query value → whole hours 1–24 (default 6); null when it isn't a number. */
export function parseHours(raw: string | null | undefined, fallback = 6): number | null {
  if (raw == null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.min(24, Math.max(1, Math.round(n)));
}

const WINDOW_STEP_MS = 2 * 60_000;
const iemStamp = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace(/[-:T]/g, "");

/** The Iowa Environmental Mesonet's local storm reports (GeoJSON), every NWS office's. */
export const IEM_LSR = "https://mesonet.agron.iastate.edu/geojson/lsr.geojson";
/** The storm reports filed between two times (ms). */
export const lsrUrl = (fromMs: number, toMs: number) => `${IEM_LSR}?sts=${iemStamp(fromMs)}&ets=${iemStamp(toMs)}`;

/**
 * IEM `sts`/`ets` (YYYYmmddHHMM, UTC) for the last `hours`. The end rounds UP
 * to the next 2 minutes, so every client in that window shares one cache key
 * and the newest reports are still inside it.
 */
export function lsrWindow(nowMs: number, hours: number): { sts: string; ets: string } {
  const end = Math.ceil(nowMs / WINDOW_STEP_MS) * WINDOW_STEP_MS;
  return { sts: iemStamp(end - hours * 3_600_000), ets: iemStamp(end) };
}

// ─── NEXRAD storm attributes (IEM nexrad_attr GeoJSON) ──────────────────────


/**
 * Mesocyclone strength: a rank number (MDA, e.g. "7" or "5L" for low-topped),
 * or the legacy text "MESO" (read as the threshold rank). "NONE", 0 and the
 * legacy shear-only classes ("UNCOR", "3DCOR") are no mesocyclone.
 */
function parseMeso(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
  const s = str(v)?.toUpperCase();
  if (!s) return null;
  const rank = /^(\d+)/.exec(s);
  if (rank) return Number(rank[1]) > 0 ? Number(rank[1]) : null;
  return s === "MESO" ? MESO_RANK : null;
}

function parseTvs(v: unknown): StormCell["tvs"] {
  const s = str(v)?.toUpperCase();
  return s === "TVS" || s === "ETVS" ? s : null;
}

/**
 * Cell motion. ASSUMPTION: IEM's `drct` follows the meteorological convention
 * (the direction the storm moves FROM, like the NWS warning motion line) and
 * `sknt` is knots. New cells have no motion yet; IEM stores them as 0°/0 kt
 * or nulls, both of which read as unknown here.
 */
function motionOf(drct: number | null, sknt: number | null): StormCell["motion"] {
  if (drct == null || sknt == null || drct > 360) return null;
  if (drct === 0 && sknt === 0) return null;
  return { fromDeg: drct % 360, speedKt: sknt };
}

/**
 * The radars look for hail this far out (km) and no farther: past it their list has 0 for all three numbers, which would
 * read as "no hail". Of 2.3 million storms past it on days of 2022 to 2026 none had one above 0, though 4 of 10 were as
 * strong as 50 dBZ and more; up to it, half of them had.
 */
export const HAIL_RANGE_KM = 230;

export interface NexradAttrOptions {
  /** Drop cells whose scan is older than `maxAgeMin` before this time (ms). */
  now?: number;
  maxAgeMin?: number;
}

/**
 * To 100 m or less. The radar gives a storm's place in whole degrees around it and whole kilometres, so to half a kilometre at best;
 * IEM works that out to 15 decimals, which were a third of what everybody's phone gets every two minutes.
 */
const round3 = (deg: number) => Math.round(deg * 1000) / 1000;

/**
 * IEM NEXRAD storm attributes → cells, most severe first. Rows need a
 * position, a radar + storm id (from the properties or a feature id such as
 * "TLX_A3"), a scan time and at least one meaningful attribute.
 */
export function parseNexradAttr(raw: unknown, { now, maxAgeMin = 45 }: NexradAttrOptions = {}): StormCell[] {
  const fallbackTime = iemTime(pick(props(raw), "generation_time", "generated_at", "valid"));
  const byId = new Map<string, StormCell>();
  for (const f of featuresOf(raw)) {
    const p = props(f.properties);
    const pos = pointOf(f, p);
    if (!pos) continue;

    let radar = str(pick(p, "nexrad", "radar", "site", "wsr"))?.toUpperCase() ?? null;
    let stormId = str(pick(p, "storm_id", "stormid", "storm", "cell_id"))?.toUpperCase() ?? null;
    if (!radar || !stormId) {
      const m = /^([A-Z0-9]{3,4})[_\-\s]([A-Z0-9]{1,3})$/i.exec(String(f.id ?? ""));
      radar ??= m?.[1]?.toUpperCase() ?? null;
      stormId ??= m?.[2]?.toUpperCase() ?? null;
    }
    if (!radar || !stormId) continue;

    const time = iemTime(pick(p, "valid", "utc_valid", "time")) ?? fallbackTime;
    if (!time) continue;
    if (now != null && maxAgeMin > 0 && now - Date.parse(time) > maxAgeMin * 60_000) continue;

    const cell: StormCell = {
      id: `${radar}-${stormId}`,
      radar,
      stormId,
      lat: round3(pos.lat),
      lon: round3(pos.lon),
      time,
      hailProb: pct(pick(p, "poh")),
      severeHailProb: pct(pick(p, "posh")),
      maxHailIn: attr(pick(p, "max_size", "maxsize", "max_hail")),
      meso: parseMeso(pick(p, "meso", "mda")),
      tvs: parseTvs(pick(p, "tvs")),
      vil: attr(pick(p, "vil")),
      maxDbz: attr(pick(p, "max_dbz", "maxdbz", "dbzm")),
      topKft: attr(pick(p, "top", "echo_top")),
      motion: motionOf(attr(pick(p, "drct", "dir")), attr(pick(p, "sknt", "speed"))),
      maxDbzHeightKft: attr(pick(p, "max_dbz_height", "max_dbz_hgt")),
      azimuthDeg: attr(pick(p, "azimuth", "az")),
      rangeKm: attr(pick(p, "range", "rng")),
    };
    // Not looked for isn't none.
    if ((cell.rangeKm ?? 0) > HAIL_RANGE_KM && !cell.hailProb && !cell.severeHailProb && !cell.maxHailIn) cell.hailProb = cell.severeHailProb = cell.maxHailIn = null;
    const meaningful =
      cell.tvs ||
      cell.meso != null ||
      (cell.severeHailProb ?? 0) > 0 ||
      (cell.hailProb ?? 0) > 0 ||
      (cell.maxHailIn ?? 0) > 0 ||
      (cell.vil ?? 0) > 0 ||
      cell.maxDbz != null ||
      (cell.topKft ?? 0) > 0 ||
      cell.motion;
    if (!meaningful) continue;

    const prev = byId.get(cell.id);
    if (!prev || cell.time > prev.time) byId.set(cell.id, cell);
  }
  return [...byId.values()].sort(
    (a, b) => cellSeverity(b) - cellSeverity(a) || (b.severeHailProb ?? -1) - (a.severeHailProb ?? -1) || a.id.localeCompare(b.id),
  );
}

// ─── Cell severity, track and ETA ───────────────────────────────────────────
