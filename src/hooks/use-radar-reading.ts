"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { inEffect } from "@/lib/alerts";
import { getJson } from "@/lib/api/http";
import { reportsNear, type AirportsNowResponse } from "@/lib/aviation/now";
import type { LatLon } from "@/lib/geo";
import type { PageStorm } from "@/lib/radar/reading-storm";
import { areaAt, farFromRadar, SEES_WELL_KM } from "@/lib/radar/areas";
import { iemSiteId, type RadarFrame } from "@/lib/radar/frames";
import { intlRadarsInView } from "@/lib/radar/intl";
import { noaaFrames, noaaLayerFor, noaaTilesUsable } from "@/lib/radar/noaa";
import { nowcastSupported, runReading } from "@/lib/radar/nowcast-client";
import { motionPair, OLD_MIN, type NowcastSource } from "@/lib/radar/nowcast-view";
import type { Reading } from "@/lib/radar/reading";
import { iceAlone, radarToMiss, readingWords, SILENT_MIN, tellsOfRain, withIce, type ReadingSaid } from "@/lib/radar/reading-words";
import { measuredNow } from "@/lib/weather/view";
import { atHour, oneStop } from "@/lib/weather/say-time";
import { convertDistanceKm } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { useAlertsHere, useForecast, useNoaaTimes, useRadarScans } from "./queries";
import { useNow } from "./use-now";
import { usePlaceZone } from "./use-place-zone";
import type { RadarLoop } from "./use-radar-loop";

const source = (f: RadarFrame): NowcastSource => ({ template: f.tileUrl, tileSize: f.tileSize ?? 256, minzoom: f.minzoom ?? 0, maxzoom: f.maxzoom });
/** The pictures it's read from reach back this far. */
const BACK_MIN = 40;

/** What falls at the airports around a place (lib/aviation/now), asked for by a tenth of a degree: neighbours share the answer. */
function useAirportsNow({ lat, lon }: LatLon, enabled: boolean) {
  const at = `lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`;
  return useQuery({
    queryKey: ["aviation", "now", at],
    // The sentence stands without it: nobody waits long, and a refusal isn't asked about again right away.
    queryFn: ({ signal }) => getJson<AirportsNowResponse>(`/api/aviation/now?${at}`, { signal, timeoutMs: 8_000 }),
    enabled,
    retry: false,
    staleTime: 4 * 60_000,
    refetchInterval: 5 * 60_000,
  });
}

/**
 * What the radar shows around the place, in words. From NOAA's mosaic, whichever radar or moment the map shows: its
 * newest scan and one about a quarter of an hour older. Null while there's nothing to say yet, and for a past date.
 */
export function useRadarReading(loop: RadarLoop, archived: boolean, arrives: PageStorm | null = null): ReadingSaid | null {
  const t = useT();
  const now = useNow(60_000);
  const timeZone = usePlaceZone();
  const units = useAppStore((s) => s.units);
  const { lat, lon } = useAppStore((s) => s.location);
  const { temp, code, time: tempAt } = useForecast().data?.current ?? {};
  const tempOld = !measuredNow(tempAt, now);
  const alerts = useAlertsHere();
  const rainAlert = useMemo(() => inEffect(alerts, now).some((a) => tellsOfRain(a.event)), [alerts, now]);
  const area = useMemo(() => areaAt({ lat, lon }), [lat, lon]);
  // Further away there's no sentence about the picture; from 200 km on it says what can be missing (`far`).
  const near = useMemo(() => areaAt({ lat, lon }, SEES_WELL_KM) !== null, [lat, lon]);
  const far = useMemo(() => farFromRadar({ lat, lon }), [lat, lon]);
  const on = !archived && near && nowcastSupported();

  // The loop's own scans when it runs on this mosaic, else the same list asked for once more.
  const shared = loop.source === "noaa" && loop.area === area && !loop.foreign;
  const layer = useMemo(() => (on && area ? noaaLayerFor(null, "N0Q", area) : null), [on, area]);
  const times = useNoaaTimes(layer, BACK_MIN, on && !shared);
  const listed = times.data?.times;
  const [usable, setUsable] = useState<boolean | null>(null);
  useEffect(() => {
    if (!on || shared) return;
    let alive = true;
    void noaaTilesUsable().then((ok) => alive && setUsable(ok));
    return () => {
      alive = false;
    };
  }, [on, shared]);
  const { frames, liveCount } = loop;
  const pair = useMemo(() => {
    if (!on) return null;
    const live = shared ? frames.slice(0, liveCount) : usable && layer && listed ? noaaFrames(layer, listed, 10, BACK_MIN * 60_000) : [];
    return motionPair(live.filter((f) => f.tileUrl && !f.approximate));
  }, [on, shared, frames, liveCount, usable, layer, listed]);

  const [read, setRead] = useState<{ key: string; place: string; time: number; reading: Reading | null } | null>(null);
  const place = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const [older, newer] = pair ?? [];
  const key = older && newer ? `${older.id}|${newer.id}|${place}` : null;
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
  }, [key]);

  // Only when the picture has nothing to show is it worth asking whether the nearest radar is in it at all.
  const seen = read?.place === place ? read.reading : null;
  const broken = loop.unavailable === "failed" || loop.unavailable === "offline";
  // NOAA's picture can't be had while the map shows somebody else's: there's nothing to say about it, but still about freezing rain.
  const down = on && !shared && (usable === false || times.isError);
  // What the nearest airports report: asked last, once there's a sentence, which stands without it. Also when that only says why there's no picture.
  const airports = useAirportsNow({ lat, lon }, !archived && nowcastSupported() && !!area && (!near || read?.place === place || broken || down));
  const reports = useMemo(() => reportsNear(airports.data?.airports, { lat, lon }, now), [airports.data, lat, lon, now]);
  const waiting = airports.isLoading;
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
    const around = { temp, tempOld, code, airports: reports, km, t };
    const full = (said: ReadingSaid): ReadingSaid => (waiting ? { ...said, waiting } : said);
    const without = (text: string, meaning: string) => full(withIce({ text, meaning, weather: "unknown" }, around));
    if (!near) return area ? without(t("No radar is near enough to tell what falls here."), "far") : { text: intlRadarsInView([lon, lat, lon, lat]).length ? t("The radar here can't be told in words.") : t("No radar reaches here."), meaning: "blind", weather: "unknown", spoken: true };
    // The last scan's words stay until the next one is read, but never another place's.
    const last = read?.place === place ? read : null;
    if (!last) return broken ? without(t("The radar picture couldn't be loaded."), "failed") : down && iceAlone(around) ? full(iceAlone(around)!) : null;
    if (!last.reading) return without(t("The radar picture couldn't be loaded."), "failed");
    const ageMin = Math.max(0, (now - last.time) / 60_000);
    if (ageMin > OLD_MIN) return without(oneStop(t("The newest radar picture is from {time}. It doesn't tell what's here now.", { time: atHour(timeZone, last.time, t) })), "old");
    return full(readingWords(last.reading, { ...around, ageMin, silent, far, rainAlert, island: area === "hawaii" || area === "carib" || area === "guam" ? area : null, clock, track }));
  }, [lat, lon, archived, near, far, area, read, place, broken, down, now, timeZone, units.distance, temp, tempOld, rainAlert, code, reports, waiting, silent, arrives, t]);
}
