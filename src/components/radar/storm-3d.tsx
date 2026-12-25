"use client";

/**
 * One storm's radar volume in the map's own space, at its true height, for whoever pressed "See it in 3D over the map"
 * (see-in-3d.tsx): the map's part and the card that says what's seen. Both come in this file only then.
 */
import { useQuery } from "@tanstack/react-query";
import { Box, CircleAlert } from "lucide-react";
import type { PlaceZone } from "@/lib/clock";
import { useEffect, useMemo } from "react";
import { useFormat } from "@/hooks/use-format";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { bearingDeg, destination, haversineKm, type LatLon } from "@/lib/geo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { MAX_PITCH } from "@/lib/map/style";
import { stormScanOffThread } from "@/lib/pro/isosurface-client";
import { finishedVolumes, volumeName } from "@/lib/pro/nexrad/aws";
import { decodeVolume } from "@/lib/pro/nexrad/client";
import { DECODED_SCALES } from "@/lib/pro/scales";
import { savesData } from "@/lib/radar/joined-client";
import { legendOf } from "@/lib/radar/safe-colors";
import { radarTown } from "@/lib/radar/site-utils";
import { clockIn } from "@/lib/weather/view";
import { useMapStyleStore } from "@/store/map-style-store";
import { closeStorm3d, useStorm3d, type Storm3dCell, type Storm3dState } from "@/store/storm-3d-store";
import { Storm3dLayer } from "../map/layers/storm-3d-layer";
import { mapAlive, SLOTS, useMapContext } from "../map/map-view";
import { Button } from "../ui/button";

/** How far around the storm's middle the scan is shown. */
const RADIUS_KM = 30;
/** Weaker echo than this is left out. */
const LEAST_DBZ = 20;
/** Points a phone and a computer get at most; there are about 170,000 in a big storm near its radar. */
const MOST = { phone: 90_000, computer: 300_000 };
/** The eye looks past the usual 60 degrees, or a storm 12 km tall wouldn't fit under the map's upper edge. */
const PITCH = 79;
const HIGHEST_PITCH = 82;
/** From this height over the ground on it's worth a word how high the lowest beam passes. */
const BLIND_KM = 0.6;
/** Someone this near looks at it from where they are. */
const FROM_HERE_KM = 90;
const LAYER = "storm-3d";

const touch = () => window.matchMedia("(pointer: coarse)").matches;

export function Storm3dOnMap({ cell, place }: { cell: Storm3dCell; place: LatLon }) {
  const { map } = useMapContext();
  const safe = useSafeColors();
  const wanted = useStorm3d((s) => s.wanted);
  const list = useQuery({ queryKey: ["storm-3d-list", cell.icao], queryFn: ({ signal }) => finishedVolumes(cell.icao, 30, null, signal), refetchInterval: 120_000, staleTime: 60_000, retry: 1 });
  const newest = list.data?.at(-1) ?? null;
  // The first one there is stays until a newer one is asked for: each is many megabytes. A phone, and a connection that costs, ask before the first too.
  useEffect(() => {
    if (newest && wanted == null && !touch() && !savesData()) useStorm3d.setState({ wanted: newest.time });
  }, [newest, wanted]);
  const file = list.data?.find((v) => v.time === wanted) ?? null;
  const name = file && volumeName(file.files);
  const scan = useQuery({
    queryKey: ["storm-3d", name, cell.lat, cell.lon, safe],
    queryFn: async () => {
      const { sweeps } = await decodeVolume(file!.files, "REF");
      const scale = safe ? { ...DECODED_SCALES.ref, stops: [...legendOf("reflectivity", "safe")] } : DECODED_SCALES.ref;
      return stormScanOffThread({ key: `${name}|REF`, sweeps }, { focus: cell, radiusKm: RADIUS_KM, threshold: LEAST_DBZ, scale, maxPoints: touch() ? MOST.phone : MOST.computer });
    },
    enabled: !!file,
    staleTime: Infinity,
    gcTime: 30_000,
    retry: 1,
  });
  const storm = scan.data;

  // 3D as the map has it, for as long as the storm stands there, and as it was afterwards.
  const in3d = useMapStyleStore((s) => s.style.terrain3d);
  useEffect(() => {
    const turn = (terrain3d: boolean) => useMapStyleStore.getState().setStyle({ terrain3d });
    if (useMapStyleStore.getState().style.terrain3d) return;
    turn(true);
    // It's a setting that stays: whoever leaves the page with the storm open didn't choose it.
    const leave = () => turn(false);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);

  useEffect(() => {
    if (!map || !in3d || !mapAlive(map)) return;
    const before = { pitch: map.getPitch(), bearing: map.getBearing(), center: map.getCenter(), zoom: map.getZoom(), padding: map.getPadding() };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // From the person's place towards the storm, or from the southeast. The map's middle is a little on this side of it.
    const near = haversineKm(place, cell) <= FROM_HERE_KM && haversineKm(place, cell) > 2;
    const bearing = near ? bearingDeg(place, cell) : -30;
    const middle = destination(cell, (bearing + 180) % 360, 9);
    map.setMaxPitch(HIGHEST_PITCH);
    const tall = map.getContainer().clientHeight;
    map.easeTo({ center: [middle.lon, middle.lat], bearing, pitch: PITCH, zoom: 10.9, padding: { ...before.padding, top: Math.max(before.padding.top ?? 0, tall * 0.45) }, duration: reduced ? 0 : 1500 });
    return () => {
      if (!mapAlive(map)) return;
      map.setMaxPitch(map.getTerrain() ? MAX_PITCH : map.getMaxPitch());
      map.easeTo({ ...before, pitch: Math.min(before.pitch, MAX_PITCH), duration: reduced ? 0 : 700 });
    };
    // The place as it was when the storm was opened: a GPS fix shouldn't turn the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, in3d, cell]);

  useEffect(() => {
    if (!map || !storm || !mapAlive(map)) return;
    map.addLayer(new Storm3dLayer(storm, 0, LAYER), map.getLayer(SLOTS.tracks) ? SLOTS.tracks : undefined);
    return () => {
      if (mapAlive(map) && map.getLayer(LAYER)) map.removeLayer(LAYER);
    };
  }, [map, storm]);

  const state = useMemo<Storm3dState>(() => {
    if (scan.data && file) {
      return { is: "shown", time: file.time, heightKm: scan.data.top.km, more: scan.data.top.more, awayKm: scan.data.awayKm, blindKm: scan.data.lowestKm, newer: newest && newest.time > file.time ? newest.time : null };
    }
    if (list.isError || scan.isError) return { is: "failed" };
    if (list.isLoading) return { is: "looking" };
    if (!newest) return { is: "none" };
    const about = { mb: (file ?? newest).bytes / 1e6, time: (file ?? newest).time };
    return { is: scan.data === null ? "empty" : file ? "loading" : "asking", ...about };
  }, [scan.data, scan.isError, list.isError, list.isLoading, file, newest]);
  useEffect(() => useStorm3d.setState({ state }), [state]);
  return null;
}

/** What's seen, how old it is and what it can't show; before that, what it will cost to load. */
export function Storm3dCard({ now, timeZone, calm }: { now: number; timeZone: PlaceZone; calm: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const { cell, state } = useStorm3d();
  const load = (time: number) => useStorm3d.setState({ wanted: time });
  if (!cell) return null;
  return (
    <section aria-label={t("Storm in 3D")} className="overlay max-w-[26rem] px-3 py-2 text-xs leading-[1.4] text-ink-2 tabular">
      <div role="status">{calm ? <p>{t("The 3D storm is put away while a warning leads. \"Show all\" brings it back.")}</p> : <Says state={state} now={now} timeZone={timeZone} fmt={fmt} t={t} icao={cell.icao} />}</div>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {!calm && state.is === "asking" && (
          <Button size="sm" variant="primary" onClick={() => load(state.time)}>
            {t("Load {n} MB", { n: Math.max(1, Math.round(state.mb)) })}
          </Button>
        )}
        {!calm && state.is === "shown" && state.newer && (
          <Button size="sm" onClick={() => load(state.newer!)}>
            {t("Newer scan, {time}", { time: clockIn(timeZone, state.newer, t.locale) })}
          </Button>
        )}
        <Button size="sm" onClick={closeStorm3d}>
          {t("Close 3D")}
        </Button>
      </div>
    </section>
  );
}

function Says({ state: s, now, timeZone, fmt, t, icao }: { state: Storm3dState; now: number; timeZone: PlaceZone; fmt: ReturnType<typeof useFormat>; t: Translator; icao: string }) {
  if (s.is === "looking") return <p>{t("Looking for the radar's newest full scan")}</p>;
  if (s.is === "none" || s.is === "failed")
    return (
      <p className="flex items-start gap-2">
        <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
        {s.is === "none" ? t("{radar} has no full scan from the last half hour.", { radar: radarTown(icao) }) : t("The 3D storm couldn't be loaded.")}
      </p>
    );
  const time = clockIn(timeZone, s.time, t.locale);
  if (s.is === "asking") return <p>{t("The radar's full scan from {time} is a big file.", { time })}</p>;
  if (s.is === "loading") return <p>{t("Loading the full scan from {time}, {n} MB", { time, n: Math.max(1, Math.round(s.mb)) })}</p>;
  if (s.is === "empty") return <p>{t("The scan from {time} has no storm here anymore.", { time })}</p>;
  const minutes = Math.max(0, Math.round((now - s.time) / 60_000));
  const height = fmt.height(Math.floor((s.heightKm * 1000) / 304.8) * 304.8);
  return (
    <>
      <p className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-ink">
        <Box className="size-3.5 shrink-0" aria-hidden />
        {t("Radar scan from {time}, {n} min ago", { time, n: minutes })}
      </p>
      <p>{t(s.more ? "Real height, not stretched. Its top is at {height} above sea level or higher: the radar looked no higher there." : "Real height, not stretched. Its top is at {height} above sea level.", { height })}</p>
      <p>
        {t("The bands are the radar's beams. Between them it didn't look, so gaps are not clear air.")}
        {s.blindKm > BLIND_KM && ` ${t("The radar is {distance} away and its lowest beam passes about {height} over the ground there.", { distance: fmt.distanceKm(s.awayKm), height: fmt.height(s.blindKm * 1000) })}`}
      </p>
    </>
  );
}
