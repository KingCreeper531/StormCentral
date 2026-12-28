"use client";

/**
 * One storm's radar volume in the map's own space, at its true height, for whoever pressed "See it in 3D over the map"
 * (see-in-3d.tsx): the map's part and the card that says what's seen. Both come in this file only then.
 */
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { CircleAlert, Info, X } from "lucide-react";
import type { PlaceZone } from "@/lib/clock";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFormat } from "@/hooks/use-format";
import { useIsDesktop, useMediaQuery } from "@/hooks/use-media-query";
import { useCanRecolor, useSafeColors } from "@/hooks/use-safe-colors";
import { bearingDeg, compassWord, destination, haversineKm, type LatLon } from "@/lib/geo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { placeInSentence } from "@/lib/opening";
import { skyFor } from "@/lib/map/stands";
import { standBack, type Spot } from "@/lib/map/stand-back";
import { mapSun } from "@/lib/map/sun";
import { MAX_PITCH, TERRAIN_SOURCE } from "@/lib/map/style";
import { stormScanOffThread } from "@/lib/pro/isosurface-client";
import { finishedInPieces, finishedVolumes, volumeName, type Level2Volume } from "@/lib/pro/nexrad/aws";
import { decodeVolume } from "@/lib/pro/nexrad/client";
import type { Top } from "@/lib/pro/volume-over-map";
import type { Toward } from "@/lib/pro/nexrad/sector";
import { DECODED_SCALES } from "@/lib/pro/scales";
import { backCloses } from "@/lib/back-closes";
import { slowConnection } from "@/lib/connection";
import { mercator } from "@/lib/pro/volume-over-map";
import type { Map as MlMap } from "maplibre-gl";
import { legendOf } from "@/lib/radar/safe-colors";
import { radarSite, radarTown } from "@/lib/radar/site-utils";
import { cn } from "@/lib/utils";
import { atSide } from "@/lib/weather/say-time";
import { clockIn } from "@/lib/weather/view";
import { useAppStore } from "@/store/app-store";
import { archiveLabel } from "./archive-strip";
import { useVisit3d } from "@/store/visit-3d-store";
import { closeStorm3d, standsAlone, useStorm3d, type Storm3dCell, type Storm3dState } from "@/store/storm-3d-store";
import { ON_GROUND, Storm3dLayer, UNDER_NAMES } from "../map/layers/storm-3d-layer";
import { BESIDE_M, Heights, scaleTop, stepOf } from "./storm-3d-heights";
import { AGE_MS, antennaOf, endsBy, inPicture, lineTimes, lowGround, movedSince, nearestScan, newestOf, paleBeside, placeAt, sameTime, shareSeen, tooNear, viewBack, WARNINGS, wider, type Around } from "./storm-3d-rules";
import { SHORT_QUERY } from "./column-size";
import { useLoop } from "./loop-context";
import type { OpeningModel } from "@/hooks/use-opening";
import type { RadarData } from "./use-radar-data";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { MAP_OVERLAY } from "../map/layers/mark-dom";
import { mapAlive, SLOTS, useMapContext } from "../map/map-context";
import { Button, IconButton } from "../ui/button";
import { Segmented } from "../ui/segmented";

/** How far around the storm's middle the scan is shown. */
const RADIUS_KM = 36;
/** Weaker echo than this is left out. */
const LEAST_DBZ = 20;
/** So many cells along each side of the block the storm is drawn from: 470 and 310 meters each. A radar's own are 250 by about 500 meters. */
const ACROSS = { phone: 128, computer: 192 };
/** From outside and low, as one sees a storm over the land: all of it, with its top and its edges, and the sky around it. */
const PITCH = 76;
/** What a storm is taken for until its scan is in, meters: how far it reaches, and how high. */
const UNKNOWN = { reachM: 18_000, topM: 14_000 };
const HIGHEST_PITCH = 82;
/** From no further away than this it opens. */
const LEAST_ZOOM = 7.8;
/** From this height over the ground on it's worth a word how high the lowest beam passes. */
const BLIND_KM = 0.6;
/** Someone this near looks at it from where they are. */
const FROM_HERE_KM = 90;
const LAYER = "storm-3d";
/** An old storm's scan is looked for this many minutes either side of the time bar's. */
const REPLAY_MIN = 20;

/** Of a live scan only the pieces looking this way are loaded (lib/pro/nexrad/sector.ts); in 72 tries on six radars that saved 46 to 71%, 60% in the mean, and the storm was the same. */
const LIVE_SHARE = 0.55;
/** Close to its radar a storm is on all sides of it: then only the turns that aren't needed are left out. */
const NEAR_SHARE = 0.8;
/** Rather too much than too little: somebody pays for it. */
const cost = (v: Level2Volume, { half }: Toward) => (v.bytes / 1e6) * ("urls" in v.files ? (half >= 180 ? NEAR_SHARE : LIVE_SHARE) : 1);

/** Which way the storm is from its radar, and how wide what's shown of it is from there. */
function toward(radar: LatLon | undefined, storm: LatLon): Toward {
  const km = radar ? haversineKm(radar, storm) : 0;
  return { az: radar ? bearingDeg(radar, storm) : 0, half: km > RADIUS_KM * 1.05 ? (Math.asin(RADIUS_KM / km) * 180) / Math.PI + 2 : 180 };
}

const WARNINGS_FIRST_MS = 10_000;
/** While warnings are being asked for, this much bigger download waits; not for ever, should they not come. */
async function afterWarnings(client: QueryClient) {
  for (const until = Date.now() + WARNINGS_FIRST_MS; client.isFetching({ queryKey: ["alerts"] }) && Date.now() < until; ) await new Promise((r) => setTimeout(r, 200));
}


/**
 * How high the ground under a storm is, km over the sea, from the pictures 3D terrain is made of. The lower quarter of
 * many spots under it, and not the one under its middle: over a single peak the same storm would be thousands of feet lower.
 */
async function groundUnder(at: LatLon): Promise<number> {
  const n = 2 ** GROUND.zoom;
  const middle = mercator(at);
  const half = GROUND.km * 1000 * middle.perM;
  const [x0, y0, wide] = [(middle.x - half) * n, (middle.y - half) * n, 2 * half * n];
  const c = new OffscreenCanvas(GROUND.across, GROUND.across).getContext("2d")!;
  // Read as they are: a height between two pixels' colors is none.
  c.imageSmoothingEnabled = false;
  const tiles: Promise<void>[] = [];
  const scale = GROUND.across / wide;
  for (let x = Math.floor(x0); x < x0 + wide; x++)
    for (let y = Math.floor(y0); y < y0 + wide; y++)
      tiles.push(
        (async () => {
          const r = await fetch(TERRAIN_SOURCE.tiles[0]!.replace("{z}", String(GROUND.zoom)).replace("{x}", String(x)).replace("{y}", String(y)), { signal: AbortSignal.timeout(GROUND.waitMs) });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          c.drawImage(await createImageBitmap(await r.blob()), (x - x0) * scale, (y - y0) * scale, scale, scale);
        })(),
      );
  await Promise.all(tiles);
  return lowGround(c.getImageData(0, 0, GROUND.across, GROUND.across).data);
}
const GROUND = { zoom: 9, km: 12, across: 48, waitMs: 5_000 };

/** The warnings' outlines once more, over the storm: it never covers an official warning. As wide as they'd be seen from above, or in this low view their far edges would be thin dashes. */
const OVER = "-over-storm";
function warningsOver(map: MlMap) {
  const times = lineTimes(map.getPitch());
  for (const l of map.getStyle().layers) {
    if (l.type !== "line" || l.source !== WARNINGS || l.id.endsWith(OVER) || !map.getLayer(LAYER)) continue;
    // All of a line grows alike, so that a double one stays two.
    const wide = Object.fromEntries((["line-width", "line-gap-width", "line-offset"] as const).flatMap((k) => (k === "line-width" || l.paint?.[k] != null ? [[k, wider(l.paint?.[k], times)]] : []))) as Partial<Record<"line-width" | "line-gap-width" | "line-offset", number>>;
    if (!map.getLayer(l.id + OVER)) map.addLayer({ ...l, id: l.id + OVER, paint: { ...l.paint, ...wide } }, SLOTS.tracks);
    else for (const [k, v] of Object.entries(wide)) if (JSON.stringify(map.getPaintProperty(l.id + OVER, k as "line-width")) !== JSON.stringify(v)) map.setPaintProperty(l.id + OVER, k as "line-width", v);
  }
}
function withoutWarningsOver(map: MlMap) {
  for (const l of map.getStyle().layers) if (l.id.endsWith(OVER)) map.removeLayer(l.id);
}

/** The way back to the view from before. What comes back with the flat map (its ground, its room beside the cards) can cut a movement short, and nobody could turn the map back then: so it's looked at once more at the end, unless somebody moves it or a storm is open again. */
function backTo(map: MlMap, before: NonNullable<ReturnType<typeof useStorm3d.getState>["before"]>, ms: number, again = 2) {
  const to = viewBack(before, map.dragRotate.isEnabled());
  let taken = false;
  const theirs = (e: { originalEvent?: unknown }) => void (taken ||= !!e.originalEvent);
  map.on("movestart", theirs);
  map.easeTo({ ...to, duration: ms });
  setTimeout(() => {
    map.off("movestart", theirs);
    if (!again || taken || !mapAlive(map) || useStorm3d.getState().cell) return;
    if (Math.abs(map.getBearing() - to.bearing) > 1 || Math.abs(map.getPitch() - to.pitch) > 1) backTo(map, before, ms, again - 1);
  }, ms + 350);
}

/** About how far a name of so many letters reaches from its middle, in pixels: what it hides under may be a little more. */
const reach = (name: string) => ({ wide: 6 + name.length * 3.6, tall: 11 });
const NAMES_MS = 1_500;
/** Pixels around a town's name that no other may reach into. */
const NAME_ROOM = 7;
/** At rest a name that the storm would cut through is gone as a whole. `gone`: which ones were before. Gives back which are now. */
function hideNames(map: MlMap, layers: readonly string[], storm: Storm3dLayer, gone: string): string {
  const hides = storm.hides();
  const behind = new Set<string>();
  if (hides)
    for (const f of map.queryRenderedFeatures({ layers: [...layers] })) {
      const name: unknown = f.properties.name;
      if (f.geometry.type !== "Point" || typeof name !== "string") continue;
      const { x, y } = map.project(f.geometry.coordinates as [number, number]);
      const { wide, tall } = reach(name);
      if (hides([x - wide, y - tall, x + wide, y + tall])) behind.add(name);
    }
  const now = JSON.stringify([...behind].sort());
  if (now !== gone) for (const id of layers) for (const what of ["text-opacity", "icon-opacity"] as const) map.setPaintProperty(id, what, behind.size ? ["case", ["in", ["get", "name"], ["literal", [...behind]]], 0, 1] : undefined);
  return now;
}

/** "#141b29" in parts of 1. */
const colorOf = (hex: unknown) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) / 255) as [number, number, number];

const touch = () => window.matchMedia("(pointer: coarse)").matches;

/** Back closes it. Beside the component: that goes and comes back with a map that's built anew, and the storm stays open. */
let step: (() => void) | null = null;
function closeByBack() {
  if (step) return;
  const done = (step = backCloses(closeStorm3d));
  const off = useStorm3d.subscribe(({ cell }) => {
    if (cell) return;
    off();
    step = null;
    done();
  });
}

/** The flat picture that belongs to the storm: the newest scan, or for an old storm the one nearest to its own. */
const toItsOwn = (loop: RadarLoop, at: number | null) => {
  const own = at == null ? null : nearestScan(loop.frames.map((f, i) => ({ i, time: f.forecast ? Infinity : f.time - 150_000 })), at);
  loop.setIndex(own ? own.i : Math.max(0, loop.liveCount - 1));
};

export function Storm3dOnMap({ cell, data, opening }: { cell: Storm3dCell; data: RadarData; opening: OpeningModel | null }) {
  const lead = opening?.opening.warning;
  const now: Around = { place: data.loc, red: lead?.level === "red" ? lead.alert.id : null, archiveAt: data.archiveAt };
  const { replay } = cell;
  const { timeZone } = data;
  const t = useT();
  const { place } = now;
  const client = useQueryClient();
  const { map, dark, basemap } = useMapContext();
  const safe = useSafeColors();
  const wanted = useStorm3d((s) => s.wanted);
  const broken = useStorm3d((s) => s.broken);
  const list = useQuery({
    queryKey: ["storm-3d-list", cell.icao, replay?.at ?? null],
    queryFn: ({ signal }) => (replay ? finishedVolumes(cell.icao, 2 * REPLAY_MIN, replay.at + REPLAY_MIN * 60_000, signal) : finishedInPieces(cell.icao, 30, signal)),
    ...(replay ? { staleTime: Infinity } : { refetchInterval: 120_000, staleTime: 60_000 }),
    retry: 1,
  });
  // Of an old storm the one the time bar stood at.
  const last = (list.data && (replay ? nearestScan(list.data, replay.at) : list.data.at(-1))) ?? null;
  // By the scan's own age, not the list's: without a connection that stays as it was.
  const tooOld = (v: Level2Volume | null) => !!v && !replay && data.now - v.time > AGE_MS.old;
  const newest = tooOld(last) ? null : last;
  const cells = useRef(data.allCells);
  useEffect(() => void (cells.current = data.allCells));
  // Each scan shows the storm where it was then: from its newest place in the list.
  const load = (v: Level2Volume) => useStorm3d.setState(({ cell }) => ({ wanted: v, cell: cell && newestOf(cell, cells.current) }));
  // The first one there is stays until a newer one is asked for: each is many megabytes. A phone, and a connection that costs, ask before the first too.
  useEffect(() => {
    if (newest && wanted == null && !touch() && !slowConnection()) load(newest);
  }, [newest, wanted]);
  const file = wanted;
  const old = tooOld(file);
  const spot = useMemo(() => (file ? placeAt(cell, file.time) : { lat: cell.lat, lon: cell.lon }), [cell, file]);
  const name = file && volumeName(file.files);
  const scan = useQuery({
    queryKey: ["storm-3d", name, spot.lat, spot.lon, safe],
    queryFn: async () => {
      await afterWarnings(client);
      const { sweeps } = await decodeVolume(file!.files, "REF", antennaOf(cell.icao), toward(radarSite(cell.icao), spot));
      const scale = safe ? { ...DECODED_SCALES.ref, stops: [...legendOf("reflectivity", "safe")] } : DECODED_SCALES.ref;
      return stormScanOffThread({ key: `${name}|REF`, sweeps }, { focus: spot, radiusKm: RADIUS_KM, threshold: LEAST_DBZ, scale, across: touch() ? ACROSS.phone : ACROSS.computer, light: mapSun(new Date(file!.time), spot.lat, spot.lon).toward });
    },
    enabled: !!file && !old,
    staleTime: Infinity,
    gcTime: 30_000,
    retry: 1,
  });
  // The ground under the storm. Where it can't be read every height is over the sea, and the card says so.
  const canRead = useCanRecolor();
  const ground = useQuery({ queryKey: ["storm-3d-ground", spot.lat, spot.lon], queryFn: () => groundUnder(spot), enabled: canRead && !!file, staleTime: Infinity, retry: 1 });
  const overSea = !canRead || ground.isError;
  const groundKm = ground.data ?? 0;
  const storm = old || !(ground.data != null || overSea) ? undefined : scan.data;
  useEffect(closeByBack, []);
  // The city under it stands up too, for as long: close in, flat houses under a tall storm would say nothing of its size.
  useEffect(() => {
    if (useVisit3d.getState().on) return;
    useVisit3d.setState({ on: true });
    return () => useVisit3d.setState({ on: false });
  }, []);
  // Something came up that ends it (storm-3d-rules).
  const [opened] = useState(() => useStorm3d.getState().opened ?? now);
  useEffect(() => useStorm3d.setState({ opened }), [opened, cell.id]);
  const leaves = useRef(false);
  const atOnce = useRef(false);
  const replaying = useRef(!!replay);
  const end = endsBy(opened, now);
  useEffect(() => {
    // To another storm of the archive the map is on its way already.
    leaves.current = end === "place" || (end === "archive" && replaying.current && useAppStore.getState().archiveAt != null);
    atOnce.current = end === "warning";
    if (end) closeStorm3d();
  }, [end]);
  // The loop waits at the newest scan, and goes on from there.
  const { loop } = useLoop();
  const alone = useStorm3d(standsAlone);
  const bar = useRef(loop);
  useEffect(() => void (bar.current = loop));
  const played = useRef(false);
  const itsTime = replay ? (file?.time ?? null) : null;
  const own = useRef(itsTime);
  useEffect(() => void (own.current = itsTime));
  useEffect(() => {
    if (!alone) return;
    played.current = bar.current.playing;
    return () => {
      toItsOwn(bar.current, own.current);
      if (played.current) bar.current.play();
    };
  }, [alone]);
  useEffect(() => {
    if (alone) toItsOwn(bar.current, itsTime);
  }, [alone, loop.liveCount, itsTime]);
  const groundNow = useRef(groundKm);
  useEffect(() => void (groundNow.current = groundKm));
  const spotNow = useRef(spot);
  useEffect(() => void (spotNow.current = spot));
  const filled = useStorm3d((s) => s.filled);
  const layer = useRef<Storm3dLayer | null>(null);
  /** The same, for what's drawn beside it. */
  const [stands, setStands] = useState<Storm3dLayer | null>(null);
  const heightUnit = useFormat().units.height;
  // By the page's layout, not by the map's width: beside the column, and on a phone held sideways, the color key lies along the map's top.
  const wide = useIsDesktop();
  const lying = useMediaQuery(SHORT_QUERY);
  const [notes] = useState(() => document.querySelector("[data-map-notes]"));
  const [top] = useState(() => notes?.closest<HTMLElement>(".isolate") ?? null);
  // Under a warning's bar the key isn't there, and the sheet reaches over the foot of what's left of the map.
  const brief = !wide && !(lying && top?.style.getPropertyValue("--slab-h") === "0px");
  const cardOnTop = useRef(brief);
  useEffect(() => void (cardOnTop.current = brief));
  /** Goes to where all of it can be seen, and the place with it. Gone once somebody has moved the map. */
  const show = useRef<((size: { reachM: number; topM: number }, ms: number) => void) | null>(null);

  // The map tilts for as long as the storm stands there, by the same rule as for all that stands on it (map/basemap-style).
  useEffect(() => {
    if (!map) return;
    useStorm3d.setState({ map });
    return () => useStorm3d.setState({ map: undefined });
  }, [map]);
  const in3d = useStorm3d((s) => s.map === map);

  const known = useRef<typeof UNKNOWN | null>(null);
  /** The zoom at which all of it was in the picture. */
  const whole = useRef(Infinity);
  /** Where the storm of the picture before stood. */
  const stood = useRef<LatLon | null>(null);
  useEffect(() => {
    known.current = storm ? { reachM: storm.reachM, topM: (storm.highestKm - groundNow.current) * 1000 } : null;
    if (!storm || !known.current) return;
    const from = stood.current;
    stood.current = storm.origin;
    if (show.current) show.current(known.current, 900);
    else if (from && map && mapAlive(map) && haversineKm(from, storm.origin) > 0.5) {
      // Somebody chose a view of their own: a newer scan keeps it, and goes with the storm.
      const { lng, lat } = map.getCenter();
      map.easeTo({ center: [lng + storm.origin.lon - from.lon, lat + storm.origin.lat - from.lat], duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900 });
    }
  }, [storm, map]);
  // A phone that's turned has another picture to put it in, once the page has made way.
  useEffect(() => {
    const id = setTimeout(() => known.current && show.current?.(known.current, 400), 300);
    return () => clearTimeout(id);
  }, [brief]);
  useEffect(() => {
    if (!map || !in3d || !mapAlive(map)) return;
    const now = { pitch: map.getPitch(), bearing: map.getBearing(), center: map.getCenter(), zoom: map.getZoom(), padding: map.getPadding() };
    const before = useStorm3d.getState().before ?? now;
    useStorm3d.setState({ before });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const highest = map.getMaxPitch();
    map.setMaxPitch(HIGHEST_PITCH);
    // Tilted this far, one sees past the last of the ground there is: that's the sky's own lowest color, and not a stripe.
    const canvas = map.getCanvas();
    canvas.style.background = String(skyFor(dark)["horizon-color"]);
    // On a wide screen the card lies over the foot of the map: the land under the storm stays above it.
    const fit = (size: typeof UNKNOWN, ms: number) => {
      const spot = spotNow.current;
      // From the person's place towards the storm, or from the southeast. The map's middle is a little on this side of it.
      const near = haversineKm(place, spot) <= FROM_HERE_KM && haversineKm(place, spot) > 2;
      const bearing = near ? bearingDeg(place, spot) : -30;
      const { clientHeight: height, clientWidth: width } = map.getContainer();
      const phone = width < 700;
      // A phone's map is narrow: there the thin outside may reach past its edge, or all of it would be tiny.
      const [reachM, topM] = [size.reachM * (phone ? 0.75 : 1), size.topM];
      const edge = before.padding;
      const padding = { top: Math.max(edge.top ?? 0, 16) + (cardOnTop.current ? 64 : 12), right: Math.max(edge.right ?? 0, 12), bottom: Math.max(edge.bottom ?? 0, 12) + (cardOnTop.current ? 20 : 64), left: Math.max(edge.left ?? 0, 12) };
      const top = scaleTop(topM, stepOf(heightUnit));
      const spots: Spot[] = [[reachM, 0, 0], [reachM, 0, topM], [0, reachM, topM], [0, -reachM, 0], [0, -reachM * 0.6, topM], [-reachM - BESIDE_M, 0, 0], [-reachM - BESIDE_M, 0, top]];
      if (near) spots.push([0, -haversineKm(place, spot) * 1000, 0]);
      // Room for the scale's words on its left.
      const { perM, away } = standBack(spots, { width, height, padding: { ...padding, left: padding.left + 58 } }, PITCH);
      // On a very low map (a phone held sideways) all of it would be a speck: then its edges may reach out of the picture.
      const fits = Math.log2(perM / (mercator(spot).perM * 512));
      const zoom = Math.max(fits, LEAST_ZOOM);
      const middle = destination(spot, away >= 0 ? bearing : (bearing + 180) % 360, (Math.abs(away) * 2 ** (fits - zoom)) / 1000);
      whole.current = zoom;
      map.easeTo({ center: [middle.lon, middle.lat], bearing, pitch: PITCH, zoom, padding: { ...padding, left: padding.left + 58 }, duration: reduced ? 0 : ms });
    };
    show.current = fit;
    useStorm3d.setState({
      moveBack: () => {
        show.current = fit;
        fit(known.current ?? UNKNOWN, 900);
      },
    });
    const moved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) show.current = null;
    };
    map.on("movestart", moved);
    show.current(known.current ?? UNKNOWN, 1500);
    return () => {
      map.off("movestart", moved);
      show.current = null;
      useStorm3d.setState({ moveBack: undefined });
      canvas.style.background = "";
      if (!mapAlive(map)) return void (useStorm3d.getState().cell || useStorm3d.setState({ before: undefined }));
      map.setMaxPitch(Math.max(MAX_PITCH, highest));
      // Another look of the map, or another storm: it's still open.
      if (useStorm3d.getState().cell) return;
      useStorm3d.setState({ before: undefined });
      // The map is on its way to the other place already.
      if (leaves.current) return void map.setPadding(before.padding);
      // The map lays itself flat when 3D goes off, and would cut this short: so it comes right after that. Under a red
      // warning at once: its bar moves the map's edges a moment later, and the way back would end there, far from the place.
      setTimeout(() => {
        if (mapAlive(map)) backTo(map, before, reduced || atOnce.current ? 0 : 700);
      }, 60);
    };
    // The place as it was when the storm was opened: a GPS fix shouldn't turn the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, in3d, cell.id, dark]);

  useEffect(() => {
    if (!map || !storm || !mapAlive(map)) return;
    const over = () => warningsOver(map);
    const signs = map.getLayersOrder().filter((id, i, all) => i > all.indexOf(SLOTS.warnings) && map.getLayer(id)?.type === "symbol");
    const names = signs.filter((id) => basemap.has(id));
    // Far off in a view this low MapLibre keeps too little room around names that can stand on any side of their dot: two ran into each other.
    const roomier = names.filter((id) => map.getLayoutProperty(id, "text-variable-anchor")).map((id) => [id, map.getLayoutProperty(id, "text-padding") as number | undefined] as const);
    for (const [id] of roomier) map.setLayoutProperty(id, "text-padding", NAME_ROOM);
    let gone = "[]";
    let looked = 0;
    // Not on "idle": a map with something moving on it is hardly ever that.
    const look = () => {
      if (map.isMoving() || performance.now() - looked < NAMES_MS || !layer.current) return;
      looked = performance.now();
      gone = hideNames(map, names, layer.current, gone);
    };
    const made = new Storm3dLayer(storm, groundNow.current * 1000, colorOf(skyFor(dark)["horizon-color"]), colorOf(skyFor(dark)["sky-color"]), dark, LAYER);
    made.setFilled(useStorm3d.getState().filled);
    try {
      map.addLayer(made, map.getLayer(SLOTS.tracks) ? SLOTS.tracks : undefined);
      if (signs[0]) map.addLayer(made.under, signs[0]);
      map.addLayer(made.onGround, map.getLayer(SLOTS.streets) ? SLOTS.streets : LAYER);
      layer.current = made;
      map.once("render", () => layer.current === made && setStands(made));
      warningsOver(map);
      map.on("idle", over);
      map.on("moveend", over);
      map.on("render", look);
    } catch {
      // Graphics that can't: the flat map stays, and the card says so.
      useStorm3d.setState({ broken: true });
    }
    return () => {
      layer.current = null;
      setStands(null);
      map.off("idle", over);
      map.off("moveend", over);
      map.off("render", look);
      if (mapAlive(map)) {
        withoutWarningsOver(map);
        for (const [id, was] of roomier) if (map.getLayer(id)) map.setLayoutProperty(id, "text-padding", was);
        for (const id of names) for (const what of ["text-opacity", "icon-opacity"] as const) if (gone !== "[]" && map.getLayer(id)) map.setPaintProperty(id, what, undefined);
      }
      for (const id of [ON_GROUND, UNDER_NAMES, LAYER]) if (mapAlive(map) && map.getLayer(id)) map.removeLayer(id);
    };
  }, [map, storm, dark, basemap]);
  useEffect(() => layer.current?.setFilled(filled), [filled]);
  const inView = useStorm3d((s) => s.inView);
  useEffect(() => layer.current?.setShown(inView), [inView, storm, map, dark]);
  const near = useStorm3d((s) => s.near);
  useEffect(() => layer.current?.setNear(!!near), [near, storm, map, dark]);
  useEffect(() => {
    if (!map || !stands || !storm) return;
    const look = () => {
      const eye = stands.eye();
      if (!eye || !mapAlive(map)) return;
      const { reachM } = storm;
      const topM = (storm.highestKm - groundNow.current) * 1000;
      const { clientWidth: width, clientHeight: height } = map.getContainer();
      const corners = [0, topM].flatMap((up) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([e, s]) => stands.spot(e! * reachM, s! * reachM, up)));
      const was = useStorm3d.getState().near;
      const near = tooNear({ eyeM: Math.hypot(eye[0], eye[1]), reachM, zoom: map.getZoom(), whole: whole.current, seen: shareSeen(corners, { width, height }) }, was);
      if (near !== was) useStorm3d.setState({ near });
    };
    map.on("render", look);
    return () => void map.off("render", look);
  }, [map, stands, storm]);
  useEffect(() => layer.current?.setGround(groundKm * 1000), [groundKm]);

  useEffect(() => {
    if (!map || !mapAlive(map)) return;
    const look = () => {
      const inView = inPicture(map, spot);
      if (useStorm3d.getState().inView !== inView) useStorm3d.setState({ inView });
    };
    look();
    map.on("move", look);
    return () => {
      map.off("move", look);
    };
  }, [map, spot]);

  const movedKm = file ? movedSince(cell, file.time, data.now) : null;
  const state = useMemo<Storm3dState>(() => {
    if (broken) return { is: "failed" };
    const newer = !replay && newest && file && newest.time > file.time ? newest : null;
    if (file && old) return { is: "old", time: file.time, newer };
    if (storm && file) {
      const over = (top: Top) => ({ ...top, km: top.km - groundKm });
      return { is: "shown", time: file.time, height: over(storm.top), heavy: storm.heavy && over(storm.heavy), own: storm.own, overSea, at: spot, movedKm, awayKm: storm.awayKm, blindKm: storm.lowestKm + storm.groundKm - groundKm, newer };
    }
    if ((!file && list.isError) || scan.isError) return { is: "failed" };
    if (!file && list.isLoading) return { is: "looking" };
    const about = file ?? newest;
    if (!about) return { is: "none" };
    return { is: scan.data === null ? "empty" : file ? "loading" : "asking", mb: cost(about, toward(radarSite(cell.icao), spot)), time: about.time };
  }, [broken, cell.icao, groundKm, overSea, storm, spot, movedKm, old, scan.data, scan.isError, list.isError, list.isLoading, file, newest, replay]);
  const says = alone && state.is === "shown" ? (replay ? `${t("Replay")}: ` : "") + t("{source}. Scan from {time}", { source: t("{site} radar alone", { site: cell.icao }), time: timeOf(state.time, replay, timeZone, t) }) : "";
  useEffect(() => useStorm3d.setState({ state, says }), [state, says]);
  const flat = loop.frames[loop.index]?.time;
  const pale = alone && state.is === "shown" ? paleBeside(state.time, flat) : 1;
  useEffect(() => useStorm3d.setState({ pale }), [pale]);
  // Put away (a red warning leads, the archive is open), it no longer stands in for the flat radar.
  useEffect(() => () => useStorm3d.setState({ state: { is: "looking" }, pale: 1, says: "" }), []);
  // The offer of other colours stands right over the notes: on a small map there isn't room for both.
  useEffect(() => {
    const offer = document.querySelector("[data-map-notes]")?.previousElementSibling;
    offer?.toggleAttribute("hidden", true);
    return () => void offer?.toggleAttribute("hidden", false);
  }, []);
  const card = <Storm3dCard now={data.now} timeZone={timeZone} place={data.loc} newest={newest} load={load} />;
  return (
    <>
      {alone && <StormTime timeZone={timeZone} />}
      {map && stands && storm && alone && top && createPortal(<Heights map={map} layer={stands} topM={(storm.highestKm - groundKm) * 1000} reachM={storm.reachM} dark={dark} />, top)}
      {notes && !brief && createPortal(card, notes)}
      {top &&
        brief &&
        createPortal(
          // A phone's sheet can reach over the foot of the map: at its top, under the warnings' bar, the way out is always free.
          <div {...MAP_OVERLAY} data-chrome className="on-frame map-cards absolute top-[calc(var(--slab-h,0px)+10px)] left-[10px] z-[33] max-w-[calc(100%-20px)] [&>.overlay]:rounded-[9px]">
            {card}
          </div>,
          top,
        )}
    </>
  );
}

/**
 * One line and one button over the map; what's seen in words, how to read it and what it can't show are behind the line
 * (open from the start where there's room). Before that, what it will cost to load.
 */
function Storm3dCard({ now, timeZone, place, newest, load }: { now: number; timeZone: PlaceZone; place: LatLon & { name: string }; newest: Level2Volume | null; load: (v: Level2Volume) => void }) {
  const t = useT();
  const { cell, state: s, filled, inView, near, moveBack } = useStorm3d();
  // Folded up at first: the storm is what somebody came to see.
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const fmt = useFormat();
  if (!cell) return null;
  const shown = s.is === "shown";
  const time = "time" in s ? timeOf(s.time, cell.replay, timeZone, t) : "";
  const line = s.is === "looking"
      ? t("Looking for the radar's newest full scan")
      : s.is === "none"
        ? t(cell.replay ? "{radar} has no full scan from around that time." : "{radar} has no full scan from the last 20 minutes.", { radar: radarTown(cell.icao) })
        : s.is === "failed"
          ? t("The 3D storm couldn't be loaded.")
          : s.is === "asking"
            ? t("The radar's full scan from {time}", { time })
            : s.is === "loading"
              ? t("Loading the full scan from {time}, {n} MB", { time, n: Math.max(1, Math.round(s.mb)) })
              : s.is === "empty"
                ? t("The scan from {time} has no storm here anymore.", { time })
                : s.is === "old"
                ? t("The scan from {time} is too old by now: the storm has moved on.", { time })
                : near && inView
                  ? t(near === "under" ? "You're under it: move back to see the whole storm." : "Too near to see it: move back to see the whole storm.")
                  : cell.replay
                    ? t(inView ? "Replay: {time}" : "The 3D storm is out of the picture. Replay: {time}", { time })
                    : t(!inView ? "The 3D storm is out of the picture. Its scan is from {time}, {n} min ago" : "3D, {time}, {n} min ago", { time, n: Math.max(0, Math.round((now - s.time) / 60_000)) }) + (inView && s.movedKm != null ? `. ${Number.isNaN(s.movedKm) ? t("The storm has likely moved on since.") : t("The storm has likely moved about {distance} since.", { distance: fmt.distanceKm(s.movedKm) })}` : "");
  const blind = shown && inView && !near && s.blindKm > BLIND_KM && !s.overSea ? blindHeight(s.blindKm, fmt) : null;
  return (
    <section ref={box} aria-label={t("Storm in 3D")} className="overlay flex max-h-[min(20rem,45svh)] flex-col px-[min(0.75rem,12px)] py-[min(0.5rem,8px)] text-[min(0.8125rem,18px)] leading-[1.35] text-ink-2 tabular" style={{ maxWidth: "min(28rem, 100%)" }}>
      <div className={cn("flex items-center justify-between gap-x-3 gap-y-1.5", !shown && "flex-wrap")}>
        {shown ? (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-7 min-w-0 flex-[1_1_9em] items-center gap-1.5 text-left font-semibold text-ink pointer-coarse:min-h-[44px]">
            <span role="status">
              {/* Whatever else the line says: it isn't now. */}
              {cell.replay && near && inView && `${t("Replay: {time}", { time })}. `}
              {line}
              {/* Gaps by the ground would pass for a storm that doesn't reach down. */}
              {blind && `${line.endsWith(".") ? "" : "."} ${t("Lowest {height} not seen by the radar.", { height: blind })}`}
            </span>
            <Info className="size-[min(1rem,20px)] shrink-0" aria-hidden />
          </button>
        ) : (
          <p role="status" className="flex min-w-0 flex-[1_1_9em] items-start gap-1.5 text-ink">
            {(s.is === "failed" || s.is === "none") && <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />}
            {line}
          </p>
        )}
        <span className="flex flex-wrap items-center gap-2">
          {shown && near && inView && moveBack && (
            <Button size="sm" variant="primary" onClick={moveBack}>
              {t("Move back")}
            </Button>
          )}
          {((shown && !(near && inView)) || s.is === "old") && s.newer && (
            <Button size="sm" onClick={() => s.newer && load(s.newer)} aria-label={t("Newer scan, {time}", { time: clockIn(timeZone, s.newer.time, t.locale) })}>
              {t("Newer scan")}
            </Button>
          )}
          {s.is === "asking" && newest && (
            <Button size="sm" variant="primary" onClick={() => load(newest)}>
              {t("Load {n} MB", { n: Math.max(1, Math.round(s.mb)) })}
            </Button>
          )}
          {shown ? (
            <IconButton label={t("Close 3D")} onClick={closeStorm3d} className="size-7! min-h-0! min-w-0! shrink-0 pointer-coarse:size-[44px]!">
              <X className="size-[20px]" aria-hidden />
            </IconButton>
          ) : (
            <Button size="sm" onClick={closeStorm3d}>
              {t("Close 3D")}
            </Button>
          )}
        </span>
      </div>
      {shown && (
        // For those who don't see the picture the words are there also while they're folded away.
        <div className={cn(open ? "mt-1.5 min-h-0 space-y-2 overflow-y-auto overscroll-contain text-[min(0.75rem,17px)]" : "sr-only")}>
          <InWords s={s} cell={cell} place={place} filled={filled} timeZone={timeZone} />
          {open && (
            <Segmented
              size="sm"
              ariaLabel={t("Between the beams")}
              value={filled ? "filled" : "seen"}
              onChange={(v) => useStorm3d.setState({ filled: v === "filled" })}
              options={[
                { value: "filled", label: t("Filled in") },
                { value: "seen", label: t("Only what the radar saw") },
              ]}
            />
          )}
        </div>
      )}
    </section>
  );
}

/** A scan's time: of an old storm with its date, always. */
const timeOf = (time: number, replay: Storm3dCell["replay"], timeZone: PlaceZone, t: Translator) => (replay ? archiveLabel(time, timeZone, t.locale) : clockIn(timeZone, time, t.locale));

/** Thousands of feet or hundreds of meters, down: "at least" has to hold. */
const down = (km: number, unit: string) => ((step) => Math.floor((km * 1000) / step + 1e-6) * step)(unit === "ft" ? 304.8 : 100);

/** How high the lowest beam passes, to 500 ft or 100 m. */
const blindHeight = (km: number, fmt: ReturnType<typeof useFormat>) => ((step) => fmt.height(Math.round((km * 1000) / step) * step))(fmt.units.height === "ft" ? 152.4 : 100);

/** The picture in words, from the numbers it's drawn from. */
function InWords({ s, cell, place, filled, timeZone }: { s: Extract<Storm3dState, { is: "shown" }>; cell: Storm3dCell; place: LatLon & { name: string }; filled: boolean; timeZone: PlaceZone }) {
  const t = useT();
  const fmt = useFormat();
  const { loop } = useLoop();
  const frame = loop.frames[loop.index];
  const pale = frame && sameTime(frame.time, s.time) ? frame : null;
  const height = (km: number) => fmt.height(down(km, fmt.units.height));
  const above = t(s.overSea ? "above sea level" : "above the ground");
  const where = { distance: fmt.distanceKm(haversineKm(place, s.at)), side: atSide(t(compassWord(bearingDeg(place, s.at))), t), place: placeInSentence(place.name) ?? t("your place") };
  return (
    <>
      <p className="text-ink">
        {t("Storm {distance} {side} of {place}.", where)}{" "}
        {s.own
          ? t(s.height.more ? "Its top is at least {height} {above}: the radar looked no higher there." : "Its top is about {height} {above}.", { height: height(s.height.km), above })
          : t(s.height.more ? "The highest rain within {distance} reaches at least {height} {above}: the radar looked no higher there." : "The highest rain within {distance} reaches about {height} {above}.", { distance: fmt.distanceKm(RADIUS_KM), height: height(s.height.km), above })}
        {s.own && s.heavy && s.heavy.km > 0.35 && ` ${t(s.heavy.more ? "Its heaviest rain reaches at least {height}." : "Its heaviest rain reaches up to {height}.", { height: height(s.heavy.km) })}`}
      </p>
      <p>
        {t("Real height, not stretched. Only {distance} around the storm's middle are shown: the rain can go on past that. The weakest rain is left out.", { distance: fmt.distanceKm(RADIUS_KM) })}{" "}
        {pale && `${t("Pale on the ground around it is the flat radar, from {time}.", { time: timeOf(pale.time, cell.replay, timeZone, t) })} `}
        {t("The line on the ground shows where its stronger rain comes down.")}{" "}
        {t(filled ? "The radar looks in bands. Between them it's worked out, and drawn softer. Wide gaps stay open: they aren't clear air." : "The radar looks in bands. Between them it didn't look: gaps aren't clear air.")}
        {s.blindKm > BLIND_KM && ` ${t("The radar is {distance} away and its lowest beam passes about {height} {above} there.", { distance: fmt.distanceKm(s.awayKm), above, height: blindHeight(s.blindKm, fmt) })}`}
      </p>
    </>
  );
}

/** In the place of the time bar while the storm stands alone: its scan's own time. The bar keeps its height, so the map doesn't move, and can't be pressed or reached. */
function StormTime({ timeZone }: { timeZone: PlaceZone }) {
  const t = useT();
  const time = useStorm3d((s) => (s.state.is === "shown" ? s.state.time : null));
  const replay = useStorm3d((s) => s.cell?.replay);
  const [place, setPlace] = useState<{ at: HTMLElement; bar: Element | null; from: number } | null>(null);
  // Again when a phone is turned: the bar is another one then.
  useLayoutEffect(() => {
    const look = () => {
      const at = document.querySelector<HTMLElement>("[data-time-bar]");
      const bar = at?.firstElementChild ?? null;
      // On a phone held upright the colour scale is the bar's first row: that stays in sight.
      const from = at?.dataset.timeBar === "scale" ? ((bar?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0) : 0;
      setPlace((was) => (was && was.at === at && was.bar === bar && was.from === from ? was : at && { at, bar, from }));
    };
    look();
    // The page puts the other bar there a moment after the window has another size.
    let later = requestAnimationFrame(look);
    const resized = () => {
      look();
      cancelAnimationFrame(later);
      later = requestAnimationFrame(look);
    };
    window.addEventListener("resize", resized);
    return () => {
      cancelAnimationFrame(later);
      window.removeEventListener("resize", resized);
    };
  }, []);
  const bar = place?.bar;
  useEffect(() => {
    bar?.toggleAttribute("inert", true);
    return () => void bar?.toggleAttribute("inert", false);
  }, [bar]);
  if (time == null || !place) return null;
  return createPortal(
    <div data-chrome className={cn("on-frame absolute inset-x-0 bottom-0 z-20 flex flex-col justify-center overflow-y-auto bg-frame px-3 text-[min(0.875rem,16px)] leading-[1.35] text-ink-2 tabular", !place.from && "border-t border-line")} style={{ top: place.from }}>
      <p className={cn("flex-none", !place.from && "px-2")}>
        <span className="font-semibold text-ink">{replay && `${t("Replay")}. `}
          {t("3D scan from {time}, only this storm.", { time: timeOf(time, replay, timeZone, t) })}</span> {t("The loop waits while 3D is open.")}
      </p>
    </div>,
    place.at,
  );
}
