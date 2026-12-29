"use client";

import { useQuery } from "@tanstack/react-query";
import type { FeatureCollection } from "geojson";
import type { AddLayerObject, ExpressionSpecification, FilterSpecification, GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLiveCells } from "@/hooks/use-live-cells";
import type { WeatherAlert } from "@/lib/api/types";
import type { PlaceZone } from "@/lib/clock";
import { onPaint, thePainter } from "@/lib/zones/painter";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { trueNow } from "@/lib/feeds/true-time";
import { FLOOD_COLOR, RIVER_BANKS } from "@/lib/flood-looks";
import { FAR_WIDTHS, NEAR_ZOOM, piecesIn } from "@/lib/living/area";
import { fetchLiving, loadPicture, PieceLoader, savesEnergy } from "@/lib/living/client";
import { GroundLayers, isPieceKind, LIGHT_LAYER, type PictureKind } from "@/lib/living/ground-layer";
import { LOOKS, type LookName } from "@/lib/living/looks";
import { fresh, LEVELS, PARTS, pictureName, LIVING_URL, STILL_URL, unpackLine, type Part } from "@/lib/living/now";
import { nightAt } from "@/lib/living/sun";
import { watchPictures } from "@/lib/living/slow";
import { frameBudget } from "@/lib/map/frame-budget";
import { GROUNDS, insertionPoints, TERRAIN_SOURCE } from "@/lib/map/style";
import { PlainUnder } from "@/lib/living/plain-under";
import { weatherOf, weatherPicture } from "@/lib/living/weather";
import { useMapStyleStore } from "@/store/map-style-store";
import { NOT_THERE, useLivingStore } from "@/store/living-store";
import { basemapSource } from "../basemap-places";
import { GrayRadar } from "../../radar/gray-radar";
import type { RadarData } from "../../radar/use-radar-data";
import { PanelBoundary } from "../../ui/panel-boundary";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useGeoJsonLayers } from "./use-geojson-source";
import { warningFeatures } from "./warnings-style";

/** One file with the layer: who has one has both. */
export { LivingKey } from "../../radar/living-key";

const CREDIT = `Living map: NOAA / NWS (NOHRSC snow, MRMS rain, river gauges), NASA GIBS (Black Marble 2016, VIIRS plants). ${TERRAIN_SOURCE.attribution}`;
const HILLSHADE = "terrain-shade";
const RIVERS = "living-rivers";
const STREETS = "living-streets";
export const WARNED = "living-warned";
const CREDITED = "living-credit";
/** The top of the living ground: right on the basemap, so under every plugin's picture, whichever came first. */
export const TOP = "living-top";
const NOW_MS = 10 * 60_000;
/** The sun moves half a degree in this time: about a pixel of the whole country. */
const SUN_MS = 2 * 60_000;
/** The map, its radar and warnings come first. This begins when they're there, or after this long. */
const WAIT_MS = 6_000;

const GRAY: ReadonlySet<PictureKind> = new Set(["snow", "lights", "relief"]);
const byLevel = ["match", ["get", "level"], ...LEVELS.flatMap((l) => [l, FLOOD_COLOR[l]]), "#ffffff"] as unknown as ExpressionSpecification;
/** Night reaches a street's lamps from this far in: before that the cities are one glow. */
const STREETS_ZOOM = 7.5;
/** Farther out a stretch of river is a short stroke, and in these colors one could take it for rain. */
const RIVERS_ZOOM = 5;

/** A picture that doesn't come is asked for again after this long, and then every so often. */
const AGAIN_MS = [5_000, 30_000];
const THEN_MS = 3 * 60_000;

/** The ground's layers and all that belongs to them go under the bands of the warnings' lines: a line stays clear on city lights and on any river. */
export const underLines = (map: Pick<MlMap, "getLayer">) => [WARNED, TOP].find((id) => map.getLayer(id));
/** Puts the mark for the top of the living ground on the map; `base`: the basemap's own layers. */
export function markTop(map: Pick<MlMap, "getLayer" | "getLayersOrder" | "addLayer">, base: ReadonlySet<string>) {
  if (map.getLayer(TOP)) return;
  const order = map.getLayersOrder();
  const slot = order.indexOf(SLOTS.base);
  const last = order.findLastIndex((id, i) => i < slot && base.has(id));
  map.addLayer({ id: TOP, type: "background", layout: { visibility: "none" } }, order[last + 1]);
}

const zoom = (...stops: number[]) => ["interpolate", ["linear"], ["zoom"], ...stops] as ExpressionSpecification;

/**
 * The living map: the ground as it really is right now (lib/living). Snow lies where NOAA's analysis has it, and high
 * rivers glow by how high they stand at their gauges. On the dark map the night comes over the country with the sun,
 * the cities shine and soaked ground is darker. All of it under the radar, and each part only while its data is new
 * enough.
 */
interface Props {
  alerts: readonly WeatherAlert[];
  /** The warnings are on the map, not only known. */
  drawn: boolean;
  /** Every tracked storm. */
  cells: readonly StormCell[];
  /** Radar pictures are on the map. */
  radar: boolean;
  /** They show something whose neutral color is a gray (velocity and the like), or old rain in gray: snow, city lights and hills in the light would pass for it. */
  grays: boolean;
  /** Something see-through lies over the whole map (a model's field, waves, the snow map): the ground under it is plain. */
  field: boolean;
}
/** It looks for what it needs itself, and a fault in it stays in it: the first load has a line for it and no more. */
export function LivingLayer({ d }: { d: RadarData }) {
  const radar = d.radar.opacity > 0.05;
  const { satellite } = useMapContext();
  // Every tracked storm, whatever signs are on.
  const { cells } = useLiveCells(true);
  const [grayRadar, setGrayRadar] = useState(false);
  // Under a radar picture of another day today's ground would be wrong.
  if (satellite || d.archived) return null;
  return (
    <PanelBoundary name="living-layer">
      <GrayRadar tell={setGrayRadar} />
      <Living alerts={d.alerts.map} drawn={d.alerts.drawn} cells={cells} radar={radar} grays={grayRadar || d.product.family !== "reflectivity"} field={d.layers.modelField !== "off" || d.layers.showWaves || d.radar.snow !== "off"} timeZone={d.timeZone} />
    </PanelBoundary>
  );
}

const NEVER = { moving: false, in3d: false };
/** Where this device couldn't keep up, for as long as the page is open: a new map mustn't try all over again. */
const gaveUp = { ...NEVER };

function Living({ timeZone, ...props }: Props & { timeZone: PlaceZone }) {
  const { map, baseLayers } = useMapContext();
  const [saves, setSaves] = useState<boolean | null>(null);
  useEffect(() => {
    let there = true;
    void savesEnergy().then((s) => {
      if (!there) return;
      setSaves(s);
      useLivingStore.setState({ resting: s });
    });
    return () => {
      there = false;
      useLivingStore.setState(NOT_THERE);
    };
  }, []);
  useEffect(() => useLivingStore.setState({ timeZone }), [timeZone]);
  // A map that jerks gives this up before anything that tells of weather. It goes on listening, so that it may come back.
  const [slow, setSlow] = useState(() => gaveUp.moving);
  useEffect(() => {
    if (!map) return;
    let first = true;
    return frameBudget(map).join("living-map", (level) => {
      // A new map begins anew. That is no sign that the device has become quicker.
      if (!first || level === "least") setSlow((gaveUp.moving = level === "least"));
      first = false;
    });
  }, [map]);
  // The automatic change of theme brings a new map: only somebody's own hand on the switch forgets that it was too much.
  useEffect(
    () => () => {
      if (!useMapStyleStore.getState().style.living) Object.assign(gaveUp, NEVER);
    },
    [],
  );
  const [begun, setBegun] = useState(false);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const begin = () => setBegun(true);
    const timer = setTimeout(begin, WAIT_MS);
    map.once("idle", begin);
    return () => {
      clearTimeout(timer);
      map.off("idle", begin);
    };
  }, [map]);
  const on = begun && saves === false && !slow;
  // In 3D every picture of the loop draws the ground anew: there a map can be too slow without being moved.
  const [stuck, setStuck] = useState(() => gaveUp.in3d);
  const terrain = useMapStyleStore((s) => s.style.terrain3d);
  if (stuck && !terrain) setStuck(false);
  useEffect(() => {
    if (!terrain) gaveUp.in3d = false;
    return on && terrain && !gaveUp.in3d ? watchPictures(() => setStuck((gaveUp.in3d = true))) : undefined;
  }, [on, terrain]);
  const paused = slow || (stuck && terrain);
  useEffect(() => useLivingStore.setState(paused ? { slow: true, drawn: null, view: null } : { slow: false }), [paused]);
  if (!map || !on || paused) return null;
  return (
    <>
      {/* Before any of the ground's own layers: effects run from the first one down. */}
      <Top map={map} />
      <Ground map={map} underLand={insertionPoints(baseLayers).hillshade} {...props} />
    </>
  );
}

function Top({ map }: { map: MlMap }) {
  const { baseLayers } = useMapContext();
  useEffect(() => {
    if (!mapAlive(map)) return;
    markTop(map, new Set(baseLayers.map((l) => l.id)));
    return () => {
      if (mapAlive(map) && map.getLayer(TOP)) map.removeLayer(TOP);
    };
  }, [map, baseLayers]);
  return null;
}

function Ground({ map, underLand, alerts, drawn, cells, radar, grays, field }: Props & { map: MlMap; underLand: string | undefined }) {
  const { dark } = useMapContext();
  const look = useMemo<LookName>(() => (dark ? "dark" : /streets|voyager/i.test(map.getStyle()?.name ?? "") ? "streets" : "light"), [map, dark]);
  const { data: now, isError } = useQuery({ queryKey: ["living"], queryFn: ({ signal }) => fetchLiving(signal), refetchInterval: (q) => (q.state.data && Object.values(q.state.data).includes(null) ? 60_000 : NOW_MS), staleTime: NOW_MS / 2 });
  /** The minute the picture is of: it also lets parts go that have become too old. */
  const [time, setTime] = useState(trueNow);
  useEffect(() => {
    const tick = () => document.hidden || setTime(trueNow());
    const id = setInterval(tick, SUN_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  const [ground, setGround] = useState<GroundLayers | null>(null);
  const start = useRef({ look, time });
  useEffect(() => {
    if (!mapAlive(map)) return;
    const g = new GroundLayers(LOOKS[start.current.look], start.current.time);
    const land = map.getLayer(HILLSHADE) ? HILLSHADE : underLand && map.getLayer(underLand) ? underLand : SLOTS.base;
    g.attach(map, map.getLayer(land) ? land : undefined, () => underLines(map));
    setGround(g);
    return () => {
      setGround(null);
      g.detach(mapAlive(map));
    };
  }, [map, underLand]);
  useEffect(() => ground?.setLook(LOOKS[look]), [ground, look]);
  useEffect(() => ground?.setTime(time), [ground, time]);

  // Plain ground under every echo; and everywhere where that can't be, or where the radar's own colors are grays.
  const [underWorks, setUnderWorks] = useState(true);
  useEffect(() => ground?.setPlainly(grays || !underWorks), [ground, grays, underWorks]);
  const under = useRef<PlainUnder | null>(null);
  useEffect(() => {
    if (!ground || !mapAlive(map)) return;
    const u = new PlainUnder([0, 0, 0], setUnderWorks);
    u.attach(map, SLOTS.outlook, SLOTS.radar, TOP);
    under.current = u;
    return () => {
      under.current = null;
      u.detach(mapAlive(map));
    };
  }, [map, ground]);
  useEffect(() => {
    const [r, g, b] = LOOKS[look].land.plain;
    under.current?.setPlain([r, g, b]);
    under.current?.turn(radar);
  }, [ground, look, radar]);

  // The pictures of the whole country, as many as this look is made of.
  const wide = map.getCanvas().width > 1400;
  const times = Object.fromEntries(PARTS.map((p) => [p, fresh(p, now?.[p], time) ? now![p] : null])) as Record<Part, number | null>;
  const width = wide ? FAR_WIDTHS[1] : FAR_WIDTHS[0];
  const has = (kind: PictureKind) => LOOKS[look].parts.includes(kind) && !(grays && GRAY.has(kind));
  const still = (kind: PictureKind, size: number) => (has(kind) ? `${STILL_URL}/${kind}-${size}.webp` : null);
  const live = (part: Part, size: number) => (has(part) && times[part] ? `${LIVING_URL}/${pictureName(part, times[part], size)}` : null);
  usePicture(ground, "home", still("home", FAR_WIDTHS[0]));
  const snowThere = usePicture(ground, "snow", live("snow", width));
  usePicture(ground, "lights", still("lights", width));
  usePicture(ground, "relief", still("relief", width));
  const wetThere = usePicture(ground, "wet", live("wet", 1024));
  const greenThere = usePicture(ground, "green", live("green", 256));
  usePicture(ground, "depth", still("depth", FAR_WIDTHS[0]));

  // Warnings and tracked storms: there it gives way at once.
  const weather = useMemo(() => weatherOf(alerts, cells), [alerts, cells]);
  useEffect(() => {
    if (!ground) return;
    let there = true;
    void weatherPicture(weather).then((image) => (there ? ground.setWeather(image) : image?.close()));
    return () => void (there = false);
  }, [ground, look, weather]);

  // Close in, the square pieces in view.
  const snow = times.snow;
  useEffect(() => {
    if (!ground || !mapAlive(map)) return;
    const kinds = LOOKS[look].parts.filter(isPieceKind).filter((k) => (k !== "snow" || snow) && !(grays && GRAY.has(k)));
    const pieces = new PieceLoader(kinds, (kind, piece) => (kind === "snow" ? `${LIVING_URL}/${pictureName("snow", snow!, `near-${piece}`)}` : `${STILL_URL}/near/${kind}-${piece}.webp`), (key, image) => ground.setPiece(key, image));
    const see = () => {
      const b = map.getBounds();
      pieces.want(map.getZoom() >= NEAR_ZOOM ? piecesIn({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }) : []);
    };
    see();
    map.on("moveend", see);
    return () => {
      map.off("moveend", see);
      pieces.stop();
    };
  }, [map, ground, snow, look, grays]);

  const rivers = fresh("rivers", now?.rivers?.time, time) ? now!.rivers : null;
  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      // The highest last: on top.
      features: LEVELS.flatMap((level) => {
        const lines = rivers?.high[level];
        return lines ? [{ type: "Feature" as const, properties: { level }, geometry: { type: "MultiLineString" as const, coordinates: lines.map(unpackLine) } }] : [];
      }),
    }),
    [rivers],
  );
  useEffect(() => {
    if (!mapAlive(map)) return;
    map.addSource(RIVERS, { type: "geojson", data: { type: "FeatureCollection", features: [] }, tolerance: 0.5 });
    const line = { type: "line", source: RIVERS, minzoom: RIVERS_ZOOM, layout: { "line-join": "round", "line-cap": "round" } } as const;
    // MapLibre names a source while a layer of it is in range: this one always is, and draws nothing.
    map.addSource(CREDITED, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: CREDIT });
    map.addLayer({ id: CREDITED, type: "line", source: CREDITED }, TOP);
    const before = underLines(map);
    const layers: AddLayerObject[] = [
      { ...line, id: `${RIVERS}-glow`, paint: { "line-color": byLevel, "line-width": zoom(5, 5, 7, 9, 9, 15, 13, 30), "line-blur": zoom(5, 4, 7, 7, 9, 12, 13, 24), "line-opacity": zoom(5, 0, 6.2, 0.5) } },
      // Between blue banks: no warning's line has those, and a red river beside a tornado warning still reads as water.
      { ...line, id: `${RIVERS}-banks`, paint: { "line-color": RIVER_BANKS, "line-width": zoom(5, 3, 7, 5.2, 9, 7.6, 13, 12), "line-opacity": zoom(5, 0, 6, 0.95) } },
      { ...line, id: RIVERS, paint: { "line-color": byLevel, "line-width": zoom(5, 1.6, 7, 3.2, 9, 5.2, 13, 9), "line-opacity": zoom(5, 0, 6, 0.95) } },
    ];
    for (const l of layers) map.addLayer(l, before);
    return () => {
      if (!mapAlive(map)) return;
      for (const l of layers) if (map.getLayer(l.id)) map.removeLayer(l.id);
      if (map.getSource(RIVERS)) map.removeSource(RIVERS);
      if (map.getLayer(CREDITED)) map.removeLayer(CREDITED);
      if (map.getSource(CREDITED)) map.removeSource(CREDITED);
    };
  }, [map]);
  useEffect(() => {
    if (mapAlive(map)) (map.getSource(RIVERS) as GeoJSONSource | undefined)?.setData(data);
  }, [map, data]);

  // Lamps along the streets, under the light: that lets them show only where the satellite saw light at night.
  const nights = !!LOOKS[look].light && !grays;
  useEffect(() => {
    if (!mapAlive(map) || !ground || !nights) return;
    const source = basemapSource(map)?.[0];
    if (!source || !map.getLayer(LIGHT_LAYER)) return;
    const roads: FilterSpecification = ["in", ["get", "kind"], ["literal", ["minor_road", "major_road", "highway"]]];
    if (!map.getLayer(STREETS))
      map.addLayer(
        { id: STREETS, type: "line", source, "source-layer": "roads", minzoom: STREETS_ZOOM, filter: roads, paint: { "line-color": "#c9cddc", "line-width": zoom(7.5, 0.7, 10, 1.2, 12, 1.4, 16, 3), "line-blur": zoom(8, 0.3, 16, 2) } },
        LIGHT_LAYER,
      );
    return () => {
      if (mapAlive(map) && map.getLayer(STREETS)) map.removeLayer(STREETS);
    };
  }, [map, ground, nights]);
  // By itself: taking the layer away and adding it again would have every tile of the background map worked out anew.
  useEffect(() => {
    if (!mapAlive(map) || !ground || !nights) return;
    const set = () => {
      const c = map.getCenter();
      if (map.getLayer(STREETS)) map.setPaintProperty(STREETS, "line-opacity", 0.35 * nightAt(time, c.lat, c.lng));
    };
    set();
    map.on("moveend", set);
    return () => void map.off("moveend", set);
  }, [map, ground, nights, time]);

  // For the settings' lines and the key: what is really drawn, of when, and what of it is in view.
  const tried = !!now || isError;
  const [snowAt, wetAt, greenAt, riversAt] = [drawnAt(snowThere, times.snow), drawnAt(wetThere, times.wet), drawnAt(greenThere, times.green), rivers?.oldest ?? null];
  useEffect(() => {
    if (!tried) return;
    const works = ground?.works !== false;
    useLivingStore.setState({ drawn: { snow: works ? snowAt : null, wet: works ? wetAt : null, green: works ? greenAt : null, rivers: riversAt } });
  }, [tried, ground, snowAt, wetAt, greenAt, riversAt, time]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const see = () => {
      const b = map.getBounds();
      const view = { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
      const inView = ([x, y]: [number, number]) => x >= view.west && x <= view.east && y >= view.south && y <= view.north;
      const c = map.getCenter();
      const spots = [[view.north, view.west], [view.north, view.east], [view.south, view.west], [view.south, view.east], [c.lat, c.lng]] as const;
      const night = Math.max(...spots.map(([lat, lon]) => nightAt(time, lat, lon)));
      const close = map.getZoom() >= RIVERS_ZOOM + 0.3;
      useLivingStore.setState({
        view: {
          look,
          night: nightAt(time, c.lat, c.lng),
          rivers: close ? LEVELS.filter((l) => rivers?.high[l]?.some((line) => unpackLine(line).some(inView))) : [],
          close,
          home: view.west < -66.9 && view.east > -124.8 && view.south < 49.4 && view.north > 24.5,
          // If the lights can't be drawn there's nothing to explain.
          lights: !!ground?.works && nights && night > 0.1,
          grays,
          field,
        },
      });
    };
    see();
    map.on("moveend", see);
    return () => void map.off("moveend", see);
  }, [map, ground, look, time, rivers, nights, grays, field]);

  return drawn ? <UnderWarnings key={look} alerts={alerts} land={GROUNDS[look]} /> : null;
}

/** Today's land along every warning's line: a light line that is clear on black would be lost on snow. Under the radar, like all of the ground. */
const LINED = new Set(["storm", "area", "edge", "outline", "spotter"]);
function UnderWarnings({ alerts, land }: { alerts: readonly WeatherAlert[]; land: string }) {
  // The very shapes whose lines are drawn (warnings-layer): the finer ones and each border once, as soon as those are here.
  const painter = useSyncExternalStore(onPaint, thePainter, thePainter);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- drawn anew with finer shapes
  const data = useMemo<FeatureCollection>(() => ({ type: "FeatureCollection", features: warningFeatures([...alerts]).features.filter((f) => LINED.has(f.properties!.look as string)) }), [alerts, painter]);
  // In helpings, as the warnings themselves go over: at once, hundreds of areas hold a phone's page up at each change.
  useGeoJsonLayers(WARNED, data, () => [{ id: WARNED, type: "line", source: WARNED, layout: { "line-join": "round" }, paint: { "line-color": land, "line-width": zoom(4, 6, 8, 13), "line-blur": zoom(4, 2.5, 8, 6), "line-opacity": 0.95 } }], TOP, { promoteId: "id" });
  return null;
}

const drawnAt = (there: boolean | undefined, time: number | null) => (there ? time : there === undefined ? undefined : null);
/** Loads a picture of the whole country and hands it to the ground; none while `url` is null. True while one is drawn, undefined while it's on its way. */
function usePicture(ground: GroundLayers | null, kind: PictureKind, url: string | null): boolean | undefined {
  const [last, setLast] = useState<{ ground: GroundLayers; url: string; there: boolean } | null>(null);
  if (!url && last) setLast(null);
  useEffect(() => {
    if (!ground || !url) return;
    const stop = new AbortController();
    void (async () => {
      for (let tried = 0; !stop.signal.aborted; tried++) {
        const image = await loadPicture(url, stop.signal);
        if (stop.signal.aborted) return image?.close();
        if (image) {
          ground.setPicture(kind, image);
          return setLast({ ground, url, there: true });
        }
        // The one before it isn't true any more.
        if (tried === AGAIN_MS.length) {
          ground.setPicture(kind, null);
          setLast({ ground, url, there: false });
        }
        await new Promise((r) => setTimeout(r, AGAIN_MS[tried] ?? THEN_MS));
      }
    })();
    return () => stop.abort();
  }, [ground, kind, url]);
  // A newer one takes the place of the last without a gap; only one that is too old goes away.
  const gone = !url;
  useEffect(() => {
    if (ground && gone) ground.setPicture(kind, null);
  }, [ground, kind, gone]);
  if (gone) return false;
  if (!ground) return undefined;
  const mine = last?.ground === ground ? last : null;
  return mine?.there || (mine?.url === url ? false : undefined);
}
