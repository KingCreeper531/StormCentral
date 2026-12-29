"use client";

import { useQueries } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { getJson } from "@/lib/api/http";
import type { NoaaTimesResponse } from "@/lib/feeds/radar";
import type { LatLon } from "@/lib/geo";
import { areaAt, areaForLoop, areasInView, canadaInView, lower48InView, REACH_KM, type MosaicAreaId } from "@/lib/radar/areas";
import type { RadarFrame } from "@/lib/radar/frames";
import { farState, farUnknown, intlRadarsInView, isOutside, matchTimes, onFar, wantFar, type MapRadarId } from "@/lib/radar/intl";
import { noaaFrame, noaaLayerFor } from "@/lib/radar/noaa";
import type { NowcastMap } from "./use-nowcast";

/** Where a map with the national radar looks. */
export interface MosaicMap {
  /** Until there is one, the place decides. */
  map: NowcastMap | null;
  place: LatLon;
  /** The map also has other countries' radar: over theirs the loop goes on, for its times. */
  intl?: boolean;
}

export interface MosaicAreas {
  /** The area the loop runs on; null where there's no radar at all. */
  area: MosaicAreaId | null;
  /** Its radars see some of the map: not where the loop only gives another country's radar its times. */
  seen: boolean;
  /** The other areas on the map. */
  others: readonly MosaicAreaId[];
  /** One of the lower 48's own radars sees some of it: Canada has the live mosaic too, but not the model, the archive or IEM's pictures. */
  lower48: boolean;
  /** Canada's radars, which that mosaic has in it too, see some of it. */
  canada: boolean;
  /** Other countries' radar that adds to it, when the map has that. */
  abroad: readonly MapRadarId[];
  /** Whether one of theirs sees this isn't known: not yet, or it couldn't be learned so far (radar/intl-load.ts). */
  asking?: "loading" | "failed" | null;
}

const NONE: readonly MosaicAreaId[] = [];
const NO_COUNTRY: readonly MapRadarId[] = [];
const LOWER_48: MosaicAreas = { area: "conus", seen: true, others: NONE, lower48: true, canada: false, abroad: NO_COUNTRY };

const unknownIn = (box: readonly number[]) => (!farUnknown(box) ? null : ["no", "loading"].includes(farState()) ? "loading" : "failed");

/** NOAA's mosaics for what a map shows. Changes only when another area comes into view or leaves it. */
export function useMosaicAreas(over: MosaicMap | undefined): MosaicAreas {
  const map = over?.map ?? null;
  const [view, setView] = useState<{ map: NowcastMap; areas: string; lower48: boolean; canada: boolean; intl: string; asking: MosaicAreas["asking"] } | null>(null);
  useEffect(() => {
    if (!map) return;
    const update = () => {
      const b = map.getBounds();
      const box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] as const;
      const areas = areasInView(box).join(",");
      if (isOutside(box)) wantFar(box);
      const intl = intlRadarsInView(box).map((r) => r.id).join(",");
      const lower48 = lower48InView(box);
      const canada = canadaInView(box);
      const asking = unknownIn(box);
      setView((v) => (v && v.map === map && v.areas === areas && v.intl === intl && v.lower48 === lower48 && v.canada === canada && v.asking === asking ? v : { map, areas, intl, lower48, canada, asking }));
    };
    update();
    map.on("moveend", update);
    // (The radars outside the US and Canada come later: then it looks again.)
    const off = onFar(update);
    return () => {
      map.off("moveend", update);
      off();
    };
  }, [map]);

  // One that takes another's place shows the same at first (the camera before the map, radar/map-stage).
  const at = map ? view : null;
  const areas = at ? at.areas : over ? (areaAt(over.place, REACH_KM) ?? "") : "conus";
  const inView = useMemo(() => (areas ? (areas.split(",") as MosaicAreaId[]) : NONE), [areas]);
  const [current, setCurrent] = useState<MosaicAreaId | null>(null);
  const area = areaForLoop(current, inView);
  if (area !== current) setCurrent(area);
  const { lat, lon } = over?.place ?? { lat: 0, lon: 0 };
  // Before the map says what it shows, the place does: "no radar here" would be wrong in Tokyo.
  const intl = !over?.intl ? "" : at ? at.intl : intlRadarsInView([lon, lat, lon, lat]).map((r) => r.id).join(",");
  const abroad = useMemo(() => (intl ? (intl.split(",") as MapRadarId[]) : NO_COUNTRY), [intl]);
  const foreign = !area && abroad.length > 0;
  const lower48 = at ? at.lower48 : lower48InView([lon, lat, lon, lat]);
  const canada = at ? at.canada : canadaInView([lon, lat, lon, lat]);
  const asking = !area && !foreign && over?.intl ? (at ? at.asking : unknownIn([lon, lat, lon, lat])) : null;
  const found = useMemo<MosaicAreas>(() => ({ area: area ?? (foreign ? "conus" : null), seen: !!area, others: inView.filter((a) => a !== area), lower48: area === "conus" ? lower48 : foreign, canada: area === "conus" && canada, abroad, asking }), [area, foreign, inView, lower48, canada, abroad, asking]);
  return over ? found : LOWER_48;
}

/** Another area's scans beside the loop's own: `index[i]` is the one for the loop's frame i, or -1. */
export interface BesideFrames {
  id: MosaicAreaId;
  frames: RadarFrame[];
  index: number[];
}

/** The other areas' scans, each matched to the loop's times by its own list of times, and the areas whose list can't be had. */
export function useBeside(areas: readonly MosaicAreaId[], loop: readonly RadarFrame[], minutes: number, enabled: boolean): { beside: BesideFrames[]; missing: MosaicAreaId[] } {
  const results = useQueries({
    queries: (enabled ? areas : NONE).map((id) => {
      const { workspace, layer } = noaaLayerFor(null, "N0Q", id)!;
      return {
        // As useNoaaTimes.
        queryKey: ["noaa-times", workspace, layer, minutes] as const,
        queryFn: ({ signal }: { signal: AbortSignal }) => getJson<NoaaTimesResponse>(`/api/radar/noaa?workspace=${workspace}&layer=${layer}&minutes=${minutes}`, { signal }),
        refetchInterval: 60_000,
        staleTime: 30_000,
        retry: 1,
      };
    }),
    combine: combineTimes,
  });
  return useMemo(() => {
    // Without a loop each shows its own newest scan. What's forecast has none of theirs.
    const times = loop.length ? loop.map((f) => (f.forecast ? Number.NaN : f.time)) : null;
    const beside: BesideFrames[] = [];
    const missing: MosaicAreaId[] = [];
    (enabled ? areas : NONE).forEach((id, i) => {
      const own = results.times[i];
      if (own?.length) beside.push({ id, ...matchTimes(own, times ?? [Date.parse(own.at(-1)!)], 12, besideFrame(id)) });
      else if (results.failed[i]) missing.push(id);
    });
    return { beside, missing };
  }, [areas, loop, enabled, results]);
}

/** With an id of its own: when the loop moves to this area, the map has the same scan twice for a moment. */
const besideFrame = (id: MosaicAreaId) => (iso: string): RadarFrame => {
  const f = noaaFrame(noaaLayerFor(null, "N0Q", id)!, iso);
  return { ...f, id: `beside-${f.id}` };
};

const combineTimes = (rs: { data?: NoaaTimesResponse; isError: boolean; isSuccess: boolean }[]) => ({ times: rs.map((r) => r.data?.times), failed: rs.map((r) => r.isError || r.isSuccess) });
