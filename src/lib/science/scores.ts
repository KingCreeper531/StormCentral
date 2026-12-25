/**
 * Go / no-go and activity indices. Each factor reports its own status so the
 * UI can explain *why* a score is low — a number alone isn't actionable.
 * Pass a translator for the text (labels, details, reasons) in the person's
 * language; English without one.
 */
import type { SkyPhase } from "../astro/sun";
import { translator, type Translator } from "../i18n/core";
import type { Tendency } from "./pressure";

export type FactorStatus = "go" | "caution" | "no-go";

export interface Factor {
  key: string;
  label: string;
  status: FactorStatus;
  detail: string;
  /** The forecast doesn't say: a caution, and nothing to call it good by. */
  unknown?: true;
}

export interface ScoreResult {
  score: number;
  status: FactorStatus;
  factors: Factor[];
}

const PENALTY: Record<FactorStatus, number> = { go: 0, caution: 14, "no-go": 45 };

function summarize(factors: Factor[]): ScoreResult {
  const score = Math.max(0, 100 - factors.reduce((s, f) => s + PENALTY[f.status], 0));
  const status: FactorStatus = factors.some((f) => f.status === "no-go")
    ? "no-go"
    : factors.some((f) => f.status === "caution")
      ? "caution"
      : "go";
  return { score, status, factors };
}

/** A score with one more factor, first in the list. */
export const withFactor = (r: ScoreResult, f: Factor): ScoreResult => summarize([f, ...r.factors]);

// ─── UAV ────────────────────────────────────────────────────────────────────

export interface DroneProfile {
  id: string;
  name: string;
  /** Manufacturer max wind resistance, m/s. */
  maxWindMs: number;
  minTempC: number;
  maxTempC: number;
  waterResistant: boolean;
}

export const DRONE_PROFILES: readonly DroneProfile[] = [
  { id: "sub250", name: "Sub-250 g (Mini class)", maxWindMs: 10.7, minTempC: -10, maxTempC: 40, waterResistant: false },
  { id: "prosumer", name: "Prosumer (Air / Mavic class)", maxWindMs: 12, minTempC: -10, maxTempC: 40, waterResistant: false },
  { id: "enterprise", name: "Enterprise (IP55, Matrice class)", maxWindMs: 15, minTempC: -20, maxTempC: 50, waterResistant: true },
  { id: "fpv", name: "FPV / racing quad", maxWindMs: 14, minTempC: -5, maxTempC: 40, waterResistant: false },
];

export interface DroneConditions {
  /** Wind, gusts, temperature and rain chance are null when the forecast has none: a caution, never calm. */
  windAtAltitudeMs: number | null;
  /** Worked out from the wind near the ground, gusts too: a caution at best, for the wind up there can be twice that. */
  windEstimated?: boolean;
  gustMs: number | null;
  precipProbPct: number | null;
  precipMm: number;
  /** The hour's weather code; null when the forecast has none, left out when it isn't asked about. */
  weatherCode?: number | null;
  visibilityM: number | null;
  /** Null: no cloud base to speak of. "unknown": the forecast doesn't say, which isn't the same. */
  ceilingM: number | null | "unknown";
  flightAltitudeM: number;
  tempC: number | null;
  /** Null: nobody could say. Left out: not asked about (custom alerts). The same for the satellites. */
  kp?: number | null;
  skyPhase: SkyPhase;
  satellitesVisible?: number | null;
}

export function droneFlyability(c: DroneConditions, p: DroneProfile, t: Translator = translator("en")): ScoreResult {
  const f: Factor[] = [];
  const unknown = (key: string, label: string) => f.push({ key, label: t(label), status: "caution", detail: t("No data"), unknown: true });
  /** The wind against what the airframe takes, `soon` and `over` as parts of that. */
  const against = (key: string, label: string, ms: number, soon: number, over: number) => {
    const part = ms / p.maxWindMs;
    f.push({
      key,
      label: t(label),
      status: part >= over ? "no-go" : part >= soon || c.windEstimated ? "caution" : "go",
      detail: t(c.windEstimated ? "About {pct}% of airframe limit, estimated from the wind near the ground" : "{pct}% of airframe limit", { pct: Math.round(part * 100) }),
      ...(c.windEstimated && part < soon && { unknown: true as const }),
    });
  };
  if (c.windAtAltitudeMs == null) unknown("wind", "Wind at altitude");
  else against("wind", "Wind at altitude", c.windAtAltitudeMs, 0.7, 1);
  if (c.gustMs == null) unknown("gust", "Gusts");
  else against("gust", "Gusts", c.gustMs, 0.8, 1.1);
  const prob = c.precipProbPct;
  const wet = c.precipMm >= 0.3 || (prob ?? 0) >= 60;
  f.push({
    key: "precip",
    label: t("Precipitation"),
    status: wet ? (p.waterResistant ? "caution" : "no-go") : prob == null || prob >= 30 ? "caution" : "go",
    detail: prob == null ? t("No data") : t("{pct}% chance", { pct: Math.round(prob) }),
    ...(prob == null && !wet && { unknown: true as const }),
  });
  // Never good to fly in, however small the chance.
  if (c.weatherCode === null) unknown("thunder", "Thunderstorms");
  else if ((c.weatherCode ?? 0) >= 95) f.push({ key: "thunder", label: t("Thunderstorms"), status: prob == null || prob >= 50 ? "no-go" : "caution", detail: t(prob == null || prob >= 50 ? "Likely this hour" : "Possible this hour") });
  if (c.visibilityM == null) unknown("visibility", "Visibility");
  else {
    f.push({
      key: "visibility",
      label: t("Visibility"),
      // 14 CFR 107.51(c): 3 statute miles from the control station.
      status: c.visibilityM < 4828 ? "no-go" : c.visibilityM < 8000 ? "caution" : "go",
      detail: c.visibilityM < 4828 ? t("Below 3 SM (Part 107 minimum)") : t("Meets VLOS minimums"),
    });
  }
  if (c.ceilingM === "unknown") unknown("ceiling", "Cloud clearance");
  else if (c.ceilingM != null) {
    const clearance = c.ceilingM - c.flightAltitudeM;
    f.push({
      key: "ceiling",
      label: t("Cloud clearance"),
      // 14 CFR 107.51(d): remain 500 ft (152 m) below clouds.
      status: clearance < 152 ? "no-go" : clearance < 300 ? "caution" : "go",
      detail: clearance < 152 ? t("Under 500 ft below cloud base") : t("{m} m below base", { m: Math.round(clearance) }),
    });
  }
  if (c.tempC == null) unknown("temp", "Battery temperature");
  else f.push({
    key: "temp",
    label: t("Battery temperature"),
    status:
      c.tempC < p.minTempC || c.tempC > p.maxTempC
        ? "no-go"
        : c.tempC < 5 || c.tempC > p.maxTempC - 5
          ? "caution"
          : "go",
    detail: c.tempC < 5 ? t("Pre-warm batteries; expect reduced capacity") : t("Within operating range"),
  });
  if (c.kp === null) unknown("kp", "Geomagnetic (Kp)");
  else if (c.kp !== undefined) {
    f.push({
      key: "kp",
      label: t("Geomagnetic (Kp)"),
      status: c.kp >= 7 ? "no-go" : c.kp >= 5 ? "caution" : "go",
      detail:
        c.kp >= 5
          ? t("G{g} storm — GNSS & compass degraded", { g: Math.min(5, Math.floor(c.kp) - 4) })
          : c.kp >= 4
            ? t("Active — minor GNSS position scatter possible")
            : t("Quiet to unsettled"),
    });
  }
  const night = c.skyPhase === "night" || c.skyPhase === "astronomical" || c.skyPhase === "nautical";
  f.push({
    key: "light",
    label: t("Daylight"),
    status: night || c.skyPhase === "civil" ? "caution" : "go",
    detail: night
      ? t("Night ops: anti-collision lighting required")
      : c.skyPhase === "civil"
        ? t("Civil twilight — lighting recommended")
        : t("Daytime operations"),
  });
  if (c.satellitesVisible === null) unknown("gnss", "GNSS satellites");
  else if (c.satellitesVisible !== undefined) {
    f.push({
      key: "gnss",
      label: t("GNSS satellites"),
      status: c.satellitesVisible < 6 ? "no-go" : c.satellitesVisible < 10 ? "caution" : "go",
      detail: t("{n} above 10° mask", { n: c.satellitesVisible }),
    });
  }
  return summarize(f);
}

// ─── Angler ─────────────────────────────────────────────────────────────────

export interface AnglerConditions {
  tendency: Tendency | null;
  inMajorPeriod: boolean;
  inMinorPeriod: boolean;
  solunarDayRating: 1 | 2 | 3 | 4;
  /** Hours from the nearest sunrise or sunset. */
  hoursFromSunEvent: number;
  /** Cloud, wind and weather are null when the forecast has none: said, never taken for clear and calm. */
  cloudPct: number | null;
  windMs: number | null;
  waterTempC: number | null;
  weatherCode: number | null;
  /** Fractional 24 h discharge change, e.g. 0.25 = +25 %. */
  flowChange24h: number | null;
}

export interface BiteIndex {
  score: number;
  /** Always English (an id as much as a label): show it with `t(label)`. */
  label: "Poor" | "Fair" | "Good" | "Excellent";
  reasons: { text: string; delta: number }[];
  safety: string | null;
  /** What the forecast doesn't say, in the reader's language. */
  missing: string[];
}

export function biteIndex(c: AnglerConditions, tr: Translator = translator("en")): BiteIndex {
  const reasons: { text: string; delta: number }[] = [];
  const add = (delta: number, text: string) => reasons.push({ delta, text: tr(text) });

  const missing: string[] = [];

  if (!c.tendency) missing.push(tr("Pressure"));
  else {
    const t = c.tendency.term;
    if (t === "falling slowly" || t === "falling") add(18, "Falling barometer ahead of a front");
    else if (t === "steady") add(10, "Stable pressure");
    else if (t === "rising slowly") add(4, "Pressure rising slowly");
    else if (t.startsWith("rising")) add(-12, "Sharp post-frontal pressure rise");
    else add(4, "Rapid pressure fall — feeding burst likely before the storm");
  }
  if (c.inMajorPeriod) add(24, "Solunar major period");
  else if (c.inMinorPeriod) add(14, "Solunar minor period");
  reasons.push({ delta: (c.solunarDayRating - 1) * 3, text: tr("Moon phase rating {n}/4", { n: c.solunarDayRating }) });
  if (c.hoursFromSunEvent <= 1.5) add(14, "Low-light feeding window (dawn/dusk)");
  else if (c.cloudPct != null && c.cloudPct >= 70) add(5, "Overcast keeps fish shallow");
  if (c.windMs == null) missing.push(tr("Wind"));
  else if (c.windMs >= 2 && c.windMs <= 6) add(8, "Light chop breaks up the surface");
  else if (c.windMs > 10) add(-14, "Strong wind — difficult presentation");
  if (c.cloudPct == null) missing.push(tr("Cloud cover"));
  if (c.waterTempC != null) {
    if (c.waterTempC >= 10 && c.waterTempC <= 24) add(8, "Active water temperature");
    else if (c.waterTempC < 4 || c.waterTempC > 29) add(-10, "Lethargic water temperature");
  }
  if (c.flowChange24h != null) {
    if (c.flowChange24h > 0.3) add(-10, "Flow rising fast — turbid water");
    else if (Math.abs(c.flowChange24h) < 0.1) add(5, "Stable river flow");
  }
  let safety: string | null = null;
  if (c.weatherCode == null) missing.push(tr("Thunderstorms"));
  else if (c.weatherCode >= 95) {
    add(-30, "Thunderstorms");
    safety = tr("Lightning risk — get off the water when thunder is audible.");
  } else if (c.weatherCode >= 51 && c.weatherCode <= 63) add(3, "Light rain washes in food");

  const score = Math.max(0, Math.min(100, Math.round(30 + reasons.reduce((s, r) => s + r.delta, 0))));
  const label = score >= 70 ? "Excellent" : score >= 50 ? "Good" : score >= 30 ? "Fair" : "Poor";
  return { score, label, reasons: reasons.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)), safety, missing };
}
