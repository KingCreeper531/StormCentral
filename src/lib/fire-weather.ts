import type { AirQuality, Forecast } from "./api/open-meteo";
import type { WeatherAlert } from "./api/types";
import type { Wildfire } from "./feeds/wildfires";
import type { Translator } from "./i18n/core";

/**
 * Fire weather and smoke from the forecast. The levels follow the shape of
 * NWS Red Flag criteria (very low humidity together with strong wind, hour by
 * hour), softened after soaking rain. They are guidance, not the official
 * fire danger rating, which comes from the local NWS office's warnings.
 */
export const FIRE_LEVELS = ["Low", "Elevated", "Critical", "Extreme"] as const;
export type FireLevel = 0 | 1 | 2 | 3;

/** 20 mph sustained / 25, 35, 50 mph gusts, in m/s. */
const MPH = 0.44704;

export function hourFireLevel(rh: number | null, wind: number | null, gust: number | null): FireLevel {
  if (rh == null) return 0;
  const w = wind ?? 0;
  const g = gust ?? w;
  if (rh <= 10 && (w >= 25 * MPH || g >= 50 * MPH)) return 3;
  if (rh <= 15 && (w >= 20 * MPH || g >= 35 * MPH)) return 2;
  if ((rh <= 25 && (w >= 15 * MPH || g >= 25 * MPH)) || (rh <= 15 && g >= 15 * MPH)) return 1;
  return 0;
}

export interface FireDay {
  /** Epoch ms of local midnight. */
  time: number;
  /** The next local midnight: 23 or 25 hours later when the clocks change. */
  end: number;
  /** Null: the forecast doesn't say enough to call it anything, least of all low. */
  level: FireLevel | null;
  minRh: number | null;
  maxGust: number | null;
  maxTemp: number | null;
  rainMm: number;
}

/**
 * The next `days` days' fire-weather level. A level needs at least two hours
 * meeting it; a wet day (≥ 2.5 mm) or a soaking in the 48 h before
 * (≥ 10 mm) drops it one step. Low is only said when no two hours still ahead
 * are unknown: they could be the ones.
 */
export function fireDays(f: Forecast, nowMs: number, days = 3): FireDay[] {
  const { time: dTime } = f.daily;
  const h = f.hourly;
  let start = dTime.findLastIndex((t) => t * 1000 <= nowMs);
  if (start < 0) start = 0;
  const out: FireDay[] = [];
  for (let d = start; d < Math.min(dTime.length, start + days); d++) {
    const from = dTime[d]! * 1000;
    const to = d + 1 < dTime.length ? dTime[d + 1]! * 1000 : from + 86_400_000;
    const counts = [0, 0, 0, 0];
    let known = 0;
    let ahead = 0;
    let minRh: number | null = null;
    let maxGust: number | null = null;
    let maxTemp: number | null = null;
    let rain = 0;
    let before = 0;
    for (let i = 0; i < h.time.length; i++) {
      const t = h.time[i]! * 1000;
      if (t > from - 48 * 3_600_000 && t <= from) before += h.precip[i] ?? 0;
      if (t < from || t >= to) continue;
      const rh = h.rh[i] ?? null;
      const gust = h.gust10[i] ?? null;
      const wind = h.wind10[i] ?? null;
      // Damp air is low whatever the wind; dry air is nothing without it.
      if (rh != null && (rh > 25 || wind != null || gust != null)) {
        known++;
        if (t + 3_600_000 > nowMs) ahead++;
      }
      const temp = h.temp[i] ?? null;
      rain += h.precip[i] ?? 0;
      if (rh != null) minRh = minRh == null ? rh : Math.min(minRh, rh);
      if (gust != null) maxGust = maxGust == null ? gust : Math.max(maxGust, gust);
      if (temp != null) maxTemp = maxTemp == null ? temp : Math.max(maxTemp, temp);
      const lvl = hourFireLevel(rh, wind, gust);
      for (let k = 1; k <= lvl; k++) counts[k]! += 1;
    }
    const unknown = Math.round((to - Math.max(from, Math.floor(nowMs / 3_600_000) * 3_600_000)) / 3_600_000) - ahead;
    let level: FireDay["level"] = ([3, 2, 1].find((k) => counts[k]! >= 2) ?? 0) as FireLevel;
    if (level && (rain >= 2.5 || before >= 10)) level = (level - 1) as FireLevel;
    if (counts[1]! < 2 && (!known || unknown >= 2)) level = null;
    out.push({ time: from, end: to, level, minRh, maxGust, maxTemp, rainMm: rain });
  }
  return out;
}

/** The NWS's own word that fires would spread fast, now or soon. */
export const isRedFlag = (a: Pick<WeatherAlert, "event">) => /^(red flag warning|extreme fire danger)$/i.test(a.event.trim());
const isFireWatch = (a: Pick<WeatherAlert, "event">) => /^fire weather watch$/i.test(a.event.trim());

/**
 * The days with the official word over our estimate: a Red Flag Warning means
 * critical conditions, a Fire Weather Watch that they may come. The forecast's
 * hourly humidity and wind can miss both, and never makes a day safer than
 * the NWS says it is.
 */
export function withFireAlerts(days: readonly FireDay[], alerts: readonly Pick<WeatherAlert, "event" | "onset" | "sent" | "ends" | "expires">[]): FireDay[] {
  return days.map((d) => {
    const least = alerts.reduce((level, a) => {
      const says = isRedFlag(a) ? 2 : isFireWatch(a) ? 1 : 0;
      return says > level && Date.parse(a.onset ?? a.sent) < d.end && Date.parse(a.ends ?? a.expires) > d.time ? says : level;
    }, 0);
    return least > (d.level ?? 0) ? { ...d, level: least as FireLevel } : d;
  });
}

export interface SmokeOutlook {
  /** PM2.5 now, µg/m³. */
  now: number | null;
  /** Highest PM2.5 in the next 48 h and when. */
  peak: number | null;
  peakTime: number | null;
  /** Aerosol optical depth now (smoke or dust anywhere in the column). */
  aod: number | null;
  label: string;
  detail: string;
}

/** Plain-language smoke and haze from PM2.5 (ground level) and AOD (the whole sky). `measured`: the index for PM2.5 of a station nearby, which goes before the model's amount. */
export function smokeOutlook(a: AirQuality, nowMs: number, measured: number | null = null): SmokeOutlook {
  // Air data saved by an older version of the app has no AOD (and may lack PM2.5).
  const { time } = a.hourly;
  const pm25 = a.hourly.pm25 ?? [];
  const aod = a.hourly.aod ?? [];
  let i0 = -1;
  for (let i = 0; i < time.length; i++) if (time[i]! * 1000 <= nowMs) i0 = i;
  const now = i0 >= 0 ? (pm25[i0] ?? null) : null;
  const aodNow = i0 >= 0 ? (aod[i0] ?? null) : null;
  let peak: number | null = null;
  let peakTime: number | null = null;
  for (let i = Math.max(0, i0); i < time.length && time[i]! * 1000 <= nowMs + 48 * 3_600_000; i++) {
    const v = pm25[i];
    if (v != null && (peak == null || v > peak)) {
      peak = v;
      peakTime = time[i]! * 1000;
    }
  }
  /** The amounts where the index reaches 200, 150, 100 and 50. */
  const pm = measured == null ? (now ?? 0) : measured > 200 ? 126 : measured > 150 ? 56 : measured > 100 ? 36 : measured > 50 ? 10 : 0;
  const [label, detail] =
    now == null && measured == null
      ? ["No data", "Nothing says how much smoke is in the air right now. If you see or smell any, take care outside."]
      : pm > 125.4
      ? ["Heavy smoke", "Very unhealthy air. Stay indoors with windows closed and filter the air if you can."]
      : pm > 55.4
        ? ["Very smoky", "Unhealthy air for everyone. Limit time outside."]
        : pm > 35.4
          ? ["Smoky", "Unhealthy for sensitive groups. Consider a mask outside if you have asthma or heart disease."]
          : pm > 9
            ? ["Mostly clear", "Slightly elevated particles; only unusually sensitive people are likely to notice."]
            : (aodNow ?? 0) >= 0.5
              ? ["Hazy sky", "Smoke or dust high overhead: hazy skies and vivid sunsets, but the air at ground level is fine."]
              : ["Clear air", aodNow == null ? "No smoke to speak of at ground level." : "No smoke or haze to speak of."];
  return { now, peak, peakTime, aod: aodNow, label, detail };
}

/** How big a wildfire is and how much of it is contained, as far as anyone has said. */
export function fireSize({ acres, contained }: Pick<Wildfire, "acres" | "contained">, t: Translator): string {
  const pct = contained == null ? null : Math.round(contained);
  if (acres == null) return pct == null ? t("Size unknown") : t("Size unknown, {pct}% contained", { pct });
  const n = Math.round(acres);
  const shown = { acres: n.toLocaleString(t.locale) };
  return pct == null ? t.plural(n, "{acres} acre", "{acres} acres", shown) : t.plural(n, "{acres} acre, {pct}% contained", "{acres} acres, {pct}% contained", { ...shown, pct });
}
