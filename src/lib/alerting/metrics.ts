/**
 * Custom-alert metrics: what can be watched, how it is computed per hour, and
 * how it is described. Pure; shared by the settings UI, the in-page watcher
 * and the Android background runner.
 */
import type { AirQuality, Forecast } from "../api/open-meteo";
import { DRONE_PROFILES } from "../science/scores";
import { windAtHeight } from "../science/wind";
import type { TempUnit, WindUnit } from "../weather/units";
import { anglerModel, flyabilityAt, windProfileAt } from "../weather/hourly-scores";
import { fallsIn, skyIn } from "../weather/hour-row";
import { hourRange } from "../weather/view";
import { translator, type Translator } from "../i18n/core";
import { convertWindMs, formatTemp, WIND_LABEL, windToMs } from "./format";
import type { RuleMetric, RuleOp } from "./types";

export type MetricGroup = "Daily" | "UAV pilot" | "Angler" | "Air quality";
type ValueKind = "temp" | "wind" | "percent" | "score" | "aqi" | "uv";

export interface MetricDef {
  id: RuleMetric;
  group: MetricGroup;
  /** Sentence-case noun phrase: "Temperature", "Wind at flight altitude". */
  label: string;
  kind: ValueKind;
  defaultOp: RuleOp;
  /** Default threshold, canonical units. */
  defaultValue: number;
  /** The lowest and highest it can be, canonical units. */
  min: number;
  max: number;
  /** Needs the air-quality feed rather than the forecast. */
  air?: boolean;
}

export const METRICS: readonly MetricDef[] = [
  { id: "temp", group: "Daily", label: "Temperature", kind: "temp", defaultOp: "below", defaultValue: 0, min: -90, max: 60 },
  { id: "gust", group: "Daily", label: "Wind gusts", kind: "wind", defaultOp: "above", defaultValue: 17.9, min: 0, max: 115 },
  { id: "precipProb", group: "Daily", label: "Hourly chance of rain", kind: "percent", defaultOp: "above", defaultValue: 50, min: 0, max: 100 },
  { id: "uv", group: "Daily", label: "UV index", kind: "uv", defaultOp: "above", defaultValue: 8, min: 0, max: 25 },
  { id: "uavWind", group: "UAV pilot", label: "Wind at flight altitude", kind: "wind", defaultOp: "below", defaultValue: 6.7, min: 0, max: 115 },
  { id: "flyability", group: "UAV pilot", label: "Flyability score", kind: "score", defaultOp: "above", defaultValue: 80, min: 0, max: 100 },
  { id: "bite", group: "Angler", label: "Bite index", kind: "score", defaultOp: "above", defaultValue: 70, min: 0, max: 100 },
  { id: "aqi", group: "Air quality", label: "US AQI", kind: "aqi", defaultOp: "above", defaultValue: 100, min: 0, max: 1000, air: true },
];

export const metricDef = (id: RuleMetric): MetricDef => METRICS.find((m) => m.id === id) ?? METRICS[0]!;

export interface UnitsLike {
  temp: TempUnit;
  wind: WindUnit;
}

/** Canonical value → number shown in the user's units. */
export function toDisplay(kind: ValueKind, v: number, units: UnitsLike): number {
  if (kind === "temp") return units.temp === "F" ? (v * 9) / 5 + 32 : v;
  if (kind === "wind") return convertWindMs(v, units.wind);
  return v;
}

/** Number in the user's units → canonical value. */
export function fromDisplay(kind: ValueKind, v: number, units: UnitsLike): number {
  if (kind === "temp") return units.temp === "F" ? ((v - 32) * 5) / 9 : v;
  if (kind === "wind") return windToMs(v, units.wind);
  return v;
}

export function unitLabel(kind: ValueKind, units: UnitsLike): string {
  return kind === "temp" ? `°${units.temp}` : kind === "wind" ? WIND_LABEL[units.wind] : kind === "percent" ? "%" : "";
}

export function formatMetric(kind: ValueKind, v: number, units: UnitsLike): string {
  if (kind === "temp") return formatTemp(v, units.temp);
  const shown = toDisplay(kind, v, units);
  const n = kind === "uv" ? Math.round(shown * 10) / 10 : Math.round(shown);
  const unit = unitLabel(kind, units);
  return unit === "%" ? `${n}%` : unit ? `${n} ${unit}` : String(n);
}

/**
 * A threshold as the person typed it, to a decimal ("17.6 mph"): it's
 * compared exactly, so rounding it to "18 mph" would misstate the alert.
 */
export function formatThreshold(kind: ValueKind, v: number, units: UnitsLike): string {
  const n = thresholdText(kind, v, units);
  const unit = unitLabel(kind, units);
  return kind === "temp" || kind === "percent" ? `${n}${unit}` : unit ? `${n} ${unit}` : n;
}

/** The number alone, for the form's field. */
export const thresholdText = (kind: ValueKind, v: number, units: UnitsLike): string => String(Math.round(toDisplay(kind, v, units) * 10) / 10);

/** What was typed in one set of units, in another ("5" °C → "41" °F). Anything that isn't a number stays as it is. */
export function retype(kind: ValueKind, text: string, from: UnitsLike, to: UnitsLike): string {
  const n = Number(text);
  if (text.trim() === "" || !Number.isFinite(n) || unitLabel(kind, from) === unitLabel(kind, to)) return text;
  return thresholdText(kind, fromDisplay(kind, n, from), to);
}

/** Whether a rule can ever change: "never" and "always" are thresholds past what the metric can be ("chance of rain above 150%"). */
export function ruleReach(metric: RuleMetric, op: RuleOp, value: number): "never" | "always" | null {
  const { min, max } = metricDef(metric);
  if (op === "above") return value >= max ? "never" : value < min ? "always" : null;
  return value <= min ? "never" : value > max ? "always" : null;
}

/** "Bite index above 70" (Spanish with `t`: "Índice de picada por encima de 70"). */
export function describeRule(metric: RuleMetric, op: RuleOp, value: number, units: UnitsLike, t: Translator = translator("en")): string {
  const def = metricDef(metric);
  const vars = { metric: t(def.label), value: formatThreshold(def.kind, value, units) };
  return op === "above" ? t("{metric} above {value}", vars) : t("{metric} below {value}", vars);
}

export interface MetricContext {
  forecast: Forecast;
  air: AirQuality | null;
  now: number;
  lat: number;
  lon: number;
  drone: { altitudeM: number; profileId: string };
  /** Measured near the place, for the bite index; without it, estimated from the air. */
  waterTempC?: number | null;
  /** How a river's flow near the place changed in a day, for the bite index (0.1 is a tenth more). */
  flowChange24h?: number | null;
}

/**
 * Hourly values of a metric from now over `hours` (epoch ms, value or null). `good`: the rule waits for a high score,
 * which only counts when everything it is made of is known; a low one is a caution, and stands as the page shows it.
 */
export function metricSeries(metric: RuleMetric, ctx: MetricContext, hours: number, good = false): { t: number; v: number | null }[] {
  const f = ctx.forecast;
  if (metric === "aqi") {
    const a = ctx.air;
    if (!a) return [];
    const t0 = ctx.now - 3_600_000;
    return a.hourly.time
      .map((s, i) => ({ t: s * 1000, v: a.hourly.usAqi[i] ?? null }))
      .filter((p) => p.t >= t0 && p.t <= ctx.now + hours * 3_600_000);
  }
  if (metric === "bite") {
    return anglerModel(f, ctx.now, ctx.lat, ctx.lon, { count: hours, gaugeWaterTempC: ctx.waterTempC, flowChange24h: ctx.flowChange24h }).hours.map((h) => ({ t: h.t, v: good && h.bite.missing.length ? null : h.bite.score }));
  }
  const idx = hourRange(f, ctx.now, hours).idx;
  const profile = DRONE_PROFILES.find((p) => p.id === ctx.drone.profileId) ?? DRONE_PROFILES[0]!;
  return idx.map((i) => {
    const t = f.hourly.time[i]! * 1000;
    switch (metric) {
      case "temp":
        return { t, v: f.hourly.temp[i] ?? null };
      case "gust":
        return { t, v: f.hourly.gust10[skyIn(f, i)] ?? null };
      case "precipProb":
        return { t, v: f.hourly.precipProb[fallsIn(f, i)] ?? null };
      case "uv":
        return { t, v: f.hourly.uv[i] ?? null };
      case "uavWind":
        return { t, v: windAtHeight(windProfileAt(f, i), ctx.drone.altitudeM)?.speedMs ?? null };
      case "flyability": {
        const { score, factors } = flyabilityAt(f, i, { altitudeM: ctx.drone.altitudeM, profile, lat: ctx.lat, lon: ctx.lon }).result;
        return { t, v: good && factors.some((x) => x.unknown) ? null : score };
      }
      default:
        return { t, v: null };
    }
  });
}

/** First hour in the window meeting the rule, or null. */
export function firstHit(series: { t: number; v: number | null }[], op: RuleOp, value: number) {
  for (const p of series) {
    if (p.v == null) continue;
    if (op === "above" ? p.v > value : p.v < value) return { t: p.t, v: p.v };
  }
  return null;
}
