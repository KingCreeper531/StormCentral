"use client";

import { useEffect, useMemo, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { areaAt, farFromRadar, SEES_WELL_KM } from "@/lib/radar/areas";
import { iemSiteId, type RadarFrame } from "@/lib/radar/frames";
import { noaaFrames, noaaLayerFor, noaaTilesUsable } from "@/lib/radar/noaa";
import { nowcastSupported, runReading } from "@/lib/radar/nowcast-client";
import { motionPair, type NowcastSource } from "@/lib/radar/nowcast-view";
import type { Reading } from "@/lib/radar/reading";
import { OLD_MIN, radarToMiss, readingWords, SILENT_MIN, type ReadingSaid } from "@/lib/radar/reading-words";
import { atHour, oneStop } from "@/lib/weather/say-time";
import { precipKind } from "@/lib/weather/rain-outlook";
import { convertDistanceKm } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import { useForecast, useNoaaTimes, useRadarScans } from "./queries";
import { useNow } from "./use-now";
import { usePlaceZone } from "./use-place-zone";
import type { RadarLoop } from "./use-radar-loop";

const source = (f: RadarFrame): NowcastSource => ({ template: f.tileUrl, tileSize: f.tileSize ?? 256, minzoom: f.minzoom ?? 0, maxzoom: f.maxzoom });
/** The pictures it's read from reach back this far. */
const BACK_MIN = 40;

/**
 * What the radar shows around the place, in words. From NOAA's mosaic, whichever radar or moment the map shows: its
 * newest scan and one about a quarter of an hour older. Null while there's nothing to say yet, and for a past date.
 */
export function useRadarReading(loop: RadarLoop, archived: boolean): ReadingSaid | null {
  const t = useT();
  const now = useNow(60_000);
  const timeZone = usePlaceZone();
  const units = useAppStore((s) => s.units);
  const { lat, lon } = useAppStore((s) => s.location);
  const temp = useForecast().data?.current.temp;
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
  const quiet = on && !!seen && !seen.here && !seen.coming && !seen.nearest;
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
    if (!near) return area ? { text: t("No radar is near enough to tell what falls here."), meaning: "far" } : { text: t("No radar here that can be told in words."), meaning: "blind", spoken: true };
    if (!nowcastSupported()) return null;
    // The last scan's words stay until the next one is read, but never another place's.
    const last = read?.place === place ? read : null;
    if (!last) return loop.unavailable === "failed" || loop.unavailable === "offline" ? { text: t("The radar picture couldn't be loaded."), meaning: "failed" } : null;
    if (!last.reading) return { text: t("The radar picture couldn't be loaded."), meaning: "failed" };
    const ageMin = Math.max(0, (now - last.time) / 60_000);
    if (ageMin > OLD_MIN) return { text: oneStop(t("The newest radar picture is from {time}. It doesn't tell what's here now.", { time: atHour(timeZone, last.time, t) })), meaning: "old" };
    const km = (d: number) => `${Math.max(1, Math.round(convertDistanceKm(d, units.distance)))}\u00a0${units.distance}`;
    return readingWords(last.reading, { ageMin, kind: precipKind(temp), km, silent, far, t });
  }, [archived, near, far, area, read, place, loop.unavailable, now, timeZone, units.distance, temp, silent, t]);
}
