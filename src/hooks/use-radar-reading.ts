"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { inEffect } from "@/lib/alerts";
import { warnedByCanada } from "@/lib/canada";
import { reportsNear } from "@/lib/aviation/now";
import type { PageStorm } from "@/lib/radar/reading-storm";
import { moreLater } from "@/lib/radar/rain-later";
import { areaAt, farFromRadar, SEES_WELL_KM } from "@/lib/radar/areas";
import { iemSiteId, type RadarFrame } from "@/lib/radar/frames";
import { INTL_RADARS, intlFrame, intlRadarsInView } from "@/lib/radar/intl";
import { noaaFrames, noaaLayerFor, noaaTilesUsable } from "@/lib/radar/noaa";
import { nowcastSupported, runReading } from "@/lib/radar/nowcast-client";
import { motionPair, OLD_MIN, type NowcastSource } from "@/lib/radar/nowcast-view";
import type { Reading } from "@/lib/radar/reading";
import { iceAlone, radarToMiss, readingWords, SILENT_MIN, tellsOfRain, withIce, type ReadingSaid } from "@/lib/radar/reading-words";
import { measuredNow } from "@/lib/weather/day-view";
import { atHour, oneStop } from "@/lib/weather/say-time";
import { convertDistanceKm } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { useAlertsHere, useForecast } from "./queries";
import { useIntlTimes, useNoaaTimes, useRadarScans } from "./radar-queries";
import { useFarRadars } from "./use-far-radars";
import { useLasting } from "./use-lasting";
import { useNow } from "./use-now";
import { usePlaceZone } from "./use-place-zone";
import { airportsNow } from "./use-airports-now";
import type { RadarLoop } from "./use-radar-loop";

const source = (f: RadarFrame): NowcastSource => ({ template: f.tileUrl, tileSize: f.tileSize ?? 256, minzoom: f.minzoom ?? 0, maxzoom: f.maxzoom });
/** So long the sentence waits for the place's time zone. */
const ZONE_MS = 4_000;
/** With no connection for a newer one, "rain here now" stands no longer than a picture is old on an ordinary day. */
const OFFLINE_OLD_MIN = 6;
const NONE = [] as const;
const AGAIN_MS = 25_000;
/** The pictures it's read from reach back this far. */
const BACK_MIN = 40;

/**
 * What the radar shows around the place, in words. From NOAA's mosaic, whichever radar or moment the map shows: its
 * newest scan and one about a quarter of an hour older; in Europe and Brazil from the pictures our server makes (radar/own). Null while there's nothing to say yet, and for a past date.
 */
export function useRadarReading(loop: RadarLoop, archived: boolean, arrives: PageStorm | null = null): ReadingSaid | null {
  const t = useT();
  const qc = useQueryClient();
  const now = useNow(60_000);
  const timeZone = usePlaceZone();
  const units = useAppStore((s) => s.units);
  const { lat, lon } = useAppStore((s) => s.location);
  const forecast = useForecast();
  const { temp, code, time: tempAt } = forecast.data?.current ?? {};
  const tempOld = !measuredNow(tempAt, now);
  const alerts = useAlertsHere();
  const rainAlert = useMemo(() => inEffect(alerts, now).some((a) => tellsOfRain(a.event)), [alerts, now]);
  const area = useMemo(() => areaAt({ lat, lon }), [lat, lon]);
  // Further away there's no sentence about the picture; from 200 km on it says what can be missing (`far`).
  const abroadKnown = useFarRadars(area === null ? [lon, lat, lon, lat] : null);
  const own = area === null && abroadKnown === "here" ? intlRadarsInView([lon, lat, lon, lat]).find((r) => r.times === "own")?.id : undefined;
  const near = useMemo(() => !!own || areaAt({ lat, lon }, SEES_WELL_KM) !== null, [own, lat, lon]);
  const farUS = useMemo(() => !own && farFromRadar({ lat, lon }), [own, lat, lon]);
  const on = !archived && near && nowcastSupported();

  // The loop's own scans when it runs on this mosaic, else the same list asked for once more.
  const shared = loop.source === "noaa" && loop.area === area && !loop.foreign;
  const layer = useMemo(() => (on && area ? noaaLayerFor(null, "N0Q", area) : null), [on, area]);
  const times = useNoaaTimes(layer, BACK_MIN, on && !shared);
  const listed = times.data?.times;
  const [ownList] = useIntlTimes(on && own ? [own] : NONE, BACK_MIN);
  const ownListed = ownList?.data?.times;
  const [usable, setUsable] = useState<boolean | null>(null);
  useEffect(() => {
    if (!on || shared || own) return;
    let alive = true;
    void noaaTilesUsable().then((ok) => alive && setUsable(ok));
    return () => {
      alive = false;
    };
  }, [on, shared, own]);
  const { frames, liveCount, offline } = loop;
  const pair = useMemo(() => {
    if (!on) return null;
    const live = own ? (ownListed ?? []).map((iso) => intlFrame(INTL_RADARS[own].whole ?? INTL_RADARS[own], iso)) : shared ? frames.slice(0, liveCount) : usable && layer && listed ? noaaFrames(layer, listed, 10, BACK_MIN * 60_000) : [];
    return motionPair(live.filter((f) => f.tileUrl && !f.approximate));
  }, [on, own, ownListed, shared, frames, liveCount, usable, layer, listed]);

  const [read, setRead] = useState<{ key: string; place: string; time: number; reading: Reading | null } | null>(null);
  const [tries, setTries] = useState(0);
  const place = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const [older, newer] = pair ?? [];
  const key = older && newer && !(shared && loop.busy) ? `${older.id}|${newer.id}|${place}` : null;
  useEffect(() => {
    if (!key || !older || !newer) return;
    let alive = true;
    void runReading({ lat, lon, older: source(older), newer: source(newer), gapMin: (newer.time - older.time) / 60_000 }).then((reading) => {
      if (alive) setRead({ key, place, time: newer.time, reading });
    });
    return () => {
      alive = false;
    };
    // The key says it all: the frames themselves are new objects with every list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tries]);
  // One that couldn't be had (a server that was busy for a moment) is tried again, not only with the next picture.
  const lost = !!key && read?.key === key && !read.reading;
  useEffect(() => {
    if (!lost) return;
    const timer = setTimeout(() => setTries((n) => n + 1), AGAIN_MS);
    return () => clearTimeout(timer);
  }, [lost, tries]);

  // Only when the picture has nothing to show is it worth asking whether the nearest radar is in it at all.
  const seen = read?.place === place ? read.reading : null;
  const broken = loop.unavailable === "failed" || loop.unavailable === "offline";
  // NOAA's picture can't be had while the map shows somebody else's: there's nothing to say about it, but still about freezing rain.
  const down = on && !shared && (own ? !!ownList?.isError : usable === false || times.isError);
  const blind = seen?.unseen;
  const far = farUS || !!blind?.near;
  // What the nearest airports report: asked last, once there's a sentence, which stands without it. Also when that only says why there's no picture.
  const airports = useQuery({ ...airportsNow({ lat, lon }), refetchInterval: 5 * 60_000, enabled: !archived && nowcastSupported() && !!area && (!near || read?.place === place || broken || down) });
  // Where no words can be made of a radar, a Canadian station's report stands in for them. Its freezing rain is told beside a picture too.
  const zone = forecast.data?.timezone;
  const abroad = !!zone && warnedByCanada({ lat, lon }, zone);
  const { data: station } = useQuery({
    queryKey: ["aviation", "station", lat, lon],
    queryFn: async () => {
      const m = await import("./word-near");
      const seen = await qc.fetchQuery(m.canadaStation({ lat, lon }));
      return { said: (at: number, warm: number | null) => m.stationNear(seen, at, warm), ice: (at: number, warm: number | null) => m.stationIce(seen, { lat, lon }, at, warm) };
    },
    enabled: !archived && abroad,
    retry: false,
    refetchInterval: 5 * 60_000,
  });
  const there = station?.said(now, temp ?? null)?.say({ t, units, now });
  const elevM = forecast.data?.elevation;
  const more = !!forecast.data && moreLater(forecast.data, now);
  const reports = useMemo(() => {
    // In Canada an airport across the border doesn't say by its own air that its snow is this place's (as in word-near).
    const near = reportsNear(abroad ? airports.data?.airports.map((a) => ({ ...a, tempC: undefined })) : airports.data?.airports, { lat, lon, elevM }, now);
    const ice = station?.ice(now, temp ?? null);
    const nearer = (r: typeof near.ice) => !r || ice!.km < r.km;
    return ice ? { ...near, ice: nearer(near.ice) ? ice : near.ice, nearest: nearer(near.nearest) ? ice : near.nearest } : near;
  }, [airports.data, abroad, lat, lon, elevM, now, station, temp]);
  // Nor is it told aloud by a clock that changes a moment later: until the forecast has named the place's. But a storm doesn't wait long for that.
  const unnamed = timeZone === null && forecast.isLoading;
  const late = useLasting(unnamed, ZONE_MS);
  const waiting = airports.isLoading || (unnamed && !late);
  const quiet = on && !!seen && !seen.here && !seen.coming && !seen.nearest && !seen.over;
  const site = useMemo(() => radarToMiss({ lat, lon }), [lat, lon]);
  const scans = useRadarScans(quiet && site ? iemSiteId(site) : null, "N0B", 60);
  const silent = useMemo(() => {
    // A list that couldn't be had, or an old one, says nothing about the radar.
    if (!quiet || !site || !scans.data || scans.isError || now - scans.dataUpdatedAt > 5 * 60_000) return null;
    const last = Date.parse(scans.data.scans.at(-1) ?? "");
    const minutes = Number.isFinite(last) ? (now - last) / 60_000 : null;
    return minutes == null || minutes > SILENT_MIN ? { icao: site, minutes } : null;
  }, [quiet, scans.data, scans.isError, scans.dataUpdatedAt, now, site]);

  return useMemo(() => {
    if (archived) return null;
    if (near && !nowcastSupported()) return null;
    const km = (d: number) => `${Math.max(1, Math.round(convertDistanceKm(d, units.distance)))}\u00a0${units.distance}`;
    // The temperature is the place's own: the forecast corrects it for the height.
    // To five minutes: it's an estimate, and shouldn't change with every scan.
    const clock = (minutes: number) => atHour(timeZone, Math.round((now + minutes * 60_000) / 300_000) * 300_000, t);
    const track = arrives && { title: arrives.from === "warning" ? null : arrives.title, turns: arrives.turns, minutes: Math.max(0, (arrives.at - now) / 60_000), hail: (arrives.storm?.maxHailIn ?? 0) >= 0.5 };
    const around = { temp, elevM, tempOld, code, airports: reports, km, t };
    const full = (said: ReadingSaid): ReadingSaid => (waiting ? { ...said, waiting } : said);
    const without = (text: string, meaning: string) => full(withIce({ text, meaning, weather: "unknown" }, around));
    if (!near && there) return full({ text: there, meaning: "station", weather: "unknown" });
    // Whether a radar looks here isn't known before the list of those abroad is.
    if (abroadKnown !== "here") return abroadKnown === "failed" ? without(t("The radar picture couldn't be loaded."), "failed") : null;
    if (!near) return area ? without(t("No radar is near enough to tell what falls here."), "far") : { text: intlRadarsInView([lon, lat, lon, lat]).length ? t("The radar here can't be told in words.") : t("No radar reaches here."), meaning: "blind", weather: "unknown", spoken: true };
    // The last scan's words stay until the next one is read, but never another place's.
    const last = read?.place === place ? read : null;
    if (!last) return broken || (own && down) ? without(t("The radar picture couldn't be loaded."), "failed") : down && iceAlone(around) ? full(iceAlone(around)!) : null;
    if (last.reading?.unseen?.here) return { text: t("No radar reaches here."), meaning: "blind", weather: "unknown", spoken: true };
    if (!last.reading) return without(t("The radar picture couldn't be loaded."), "failed");
    const ageMin = Math.max(0, (now - last.time) / 60_000);
    // Without a map the loop has no pictures to call old: it only says that there's no connection.
    if (ageMin > (offline || loop.unavailable === "offline" ? OFFLINE_OLD_MIN : OLD_MIN)) return without(oneStop(t("The newest radar picture is from {time}. It doesn't tell what's here now.", { time: atHour(timeZone, last.time, t) })), "old");
    return full(readingWords(last.reading, { ...around, ageMin, silent, far, part: !!blind?.part, highest: own === "opera", rainAlert, more, island: area === "hawaii" || area === "carib" || area === "guam" ? area : null, clock, track }));
  }, [lat, lon, archived, near, far, abroadKnown, own, blind, area, read, place, broken, down, now, timeZone, units.distance, temp, elevM, tempOld, rainAlert, more, code, reports, waiting, silent, arrives, offline, loop.unavailable, t, there]);
}
