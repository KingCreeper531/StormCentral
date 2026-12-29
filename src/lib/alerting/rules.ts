/**
 * Custom alerts ("wind above 25 mph at the lake"), told like the warnings by the engine beside this. In a file of its own:
 * the page needs it only for who has one, and a warning never waits for it.
 */
import type { AirQuality, Forecast } from "../api/open-meteo";
import type { WeatherAlert } from "../api/types";
import { translator } from "../i18n/core";
import { fallsIn } from "../weather/hour-row";
import { isStorm } from "../day-chance";
import { advisedBetween, isGaleAtSea, warnedBetween, type Care } from "../warned-hours";
import type { LatLon } from "../geo";
import { warnedByCanada } from "../canada";
import { clockAround, clockBy, dayKeyAt, hashId } from "./format";
import { listOrNobody } from "./known-list";
import { describeRule, firstHit, formatMetric, metricDef, metricSeries } from "./metrics";
import type { AlertRule, AppNotification, SavedPlace, WatchConfig } from "./types";
import { ALARM_KEY, oneStop, readJson, shown, type EngineIO } from "./engine";

const FIRED_KEY = "fired-rules";

export interface ForecastCache {
  forecasts: Map<string, Forecast>;
  air: Map<string, AirQuality>;
}

function ruleNotification(rule: AlertRule, place: SavedPlace, hit: { t: number; v: number }, f: Forecast, cfg: WatchConfig, now: number, waterEstimated: boolean, unwarned: boolean): AppNotification {
  const lang = cfg.lang ?? "en";
  const t = translator(lang);
  const def = metricDef(rule.metric);
  const off = f.utcOffsetSeconds;
  const day = dayKeyAt(hit.t, off);
  const vars = { metric: t(def.label), value: formatMetric(def.kind, hit.v, cfg.units), time: clockBy(clockAround(place, off), hit.t, lang, cfg.clock === "24") };
  const body = oneStop(
    hit.t <= now
      ? t("{metric} {value} now.", vars)
      : day === dayKeyAt(now + 86_400_000, off)
        ? t("{metric} {value} tomorrow at {time}.", vars)
        : t("{metric} {value} at {time}.", vars),
  );
  return {
    id: hashId(`rule:${rule.id}:${day}`),
    title: t("{place}: {rule}", { place: place.name, rule: describeRule(rule.metric, rule.op, rule.value, cfg.units, t) }),
    // Nobody we ask warns there: it mustn't read as if somebody had looked.
    body: [body, unwarned && t("Official warnings there weren't checked."), waterEstimated && t("The water's temperature is estimated.")].filter(Boolean).join(" "),
    kind: "custom",
  };
}

/** It rings for five minutes at most; more than that is an old note and another clock. */
const ALARM_MAX_MS = 6 * 60_000;

function alarmRings(io: EngineIO): boolean {
  const left = Number(io.kvGet(ALARM_KEY) ?? 0) - Date.now();
  return left > 0 && left < ALARM_MAX_MS;
}

/** Rules that wait for a good hour outdoors: such a notification reads like a go-ahead. */
const isGoAhead = ({ metric, op }: AlertRule) => (op === "above" ? metric === "flyability" || metric === "bite" : metric === "uavWind");

/** By the caller's map of the coasts; without an answer the place counts as beside the water. */
async function nearSea(io: EngineIO, place: LatLon): Promise<boolean> {
  try {
    return (await io.nearSea?.(place)) ?? true;
  } catch {
    return true;
  }
}

/**
 * Evaluate enabled custom alerts. Each rule notifies at most once per local
 * day of the hour that meets it.
 */
export async function checkRules(cfg: WatchConfig, io: EngineIO, cache: ForecastCache = { forecasts: new Map(), air: new Map() }) {
  const sent: AppNotification[] = [];
  const rules = cfg.rules.filter((r) => r.enabled);
  const fired = readJson<Record<string, string>>(io, FIRED_KEY, {});
  const now = io.now();
  const lists = new Map<string, Awaited<ReturnType<typeof listOrNobody>>>();

  for (const rule of rules) {
    const place = cfg.places.find((p) => p.id === rule.placeId);
    if (!place || !cfg.settings.enabled || cfg.settings.custom === false) continue;
    try {
      let f = cache.forecasts.get(place.id);
      if (!f) {
        f = await io.fetchForecast(place.lat, place.lon);
        cache.forecasts.set(place.id, f);
      }
      // Its chances of rain are one figure for a block of hours, much higher than an hour's own: it would fire on those.
      if (rule.metric === "precipProb" && f.source === "nws") continue;
      let air: AirQuality | null = null;
      if (metricDef(rule.metric).air) {
        air = cache.air.get(place.id) ?? (await io.fetchAir(place.lat, place.lon));
        cache.air.set(place.id, air);
      }
      const water = rule.metric === "bite" ? await io.fetchWater?.(place).catch(() => null) : null;
      const series = metricSeries(rule.metric, { forecast: f, air, waterTempC: water?.tempC, flowChange24h: water?.flowChange24h, now, lat: place.lat, lon: place.lon, drone: cfg.drone }, rule.hours, rule.op === "above");
      let hit = firstHit(series, rule.op, rule.value);
      let unwarned = false;
      if (!hit) continue;
      if (isGoAhead(rule) && fired[rule.id] !== dayKeyAt(hit.t, f.utcOffsetSeconds)) {
        if (!lists.has(place.id)) lists.set(place.id, await listOrNobody(place, io));
        const { alerts, nobody } = lists.get(place.id)!;
        // Not known: the next check asks again.
        if (!alerts) continue;
        unwarned = nobody;
        const list = nobody ? [...alerts, ...(io.abroad?.(place) ?? [])] : alerts;
        const water = rule.metric === "bite";
        const thunder = (at: number) => isStorm(f.hourly.code[fallsIn(f, f.hourly.time.indexOf(at / 1000))]);
        // Nor into one with an advisory about being out there: the page says it beside the hour, a notification has no room for it.
        const about: Care[] = water ? ["water", "watch"] : ["air", "wind", "fog"];
        /** The first good hour under these. Nobody is called out while one to act on is on, not even for tonight: it's told once that's over, if it's still so. */
        const good = (all: readonly WeatherAlert[]) => {
          if (warnedBetween(all, now, now + 1, now, water)?.level === "stop") return null;
          const clear = (from: number, to: number) => !warnedBetween(all, from, to, now, water) && !about.some((x) => advisedBetween(all, x, from, to, now));
          return firstHit(series.filter((p) => !thunder(p.t) && clear(Math.max(p.t, now), p.t + 3_600_000)), rule.op, rule.value);
        };
        hit = good(list);
        // What is out for the sea beside a harbor town isn't in its own list; for flying only the gales count, as on its page. Asked only there, and when it's about to be told; without an answer the next check asks again.
        if (hit && io.fetchAtSea && fired[rule.id] !== dayKeyAt(hit.t, f.utcOffsetSeconds) && (await nearSea(io, place))) {
          const sea = await io.fetchAtSea(place.lat, place.lon).catch(() => null);
          // Off a Canadian town the weather service's silence says nothing, nor does a list that may lack one.
          hit = sea && !sea.partial && (sea.canada || !warnedByCanada(place, f.timezone)) ? good([...list, ...(water ? sea.alerts : sea.alerts.filter(isGaleAtSea))]) : null;
        }
        if (!hit) continue;
      }
      const day = dayKeyAt(hit.t, f.utcOffsetSeconds);
      if (fired[rule.id] === day) continue;
      // On Android any notification with a sound ends the alarm's. The next check tells it.
      if (alarmRings(io)) continue;
      const n = ruleNotification(rule, place, hit, f, cfg, now, rule.metric === "bite" && water?.tempC == null, unwarned);
      // Refused, it comes with the next check.
      if (!(await shown(io, n))) continue;
      fired[rule.id] = day;
      sent.push(n);
    } catch (err) {
      io.log?.(`rule ${rule.id} failed: ${String(err)}`);
    }
  }
  // Drop bookkeeping for rules that no longer exist.
  for (const id of Object.keys(fired)) if (!cfg.rules.some((r) => r.id === id)) delete fired[id];
  io.kvSet(FIRED_KEY, JSON.stringify(fired));
  return { sent, cache };
}
