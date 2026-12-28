"use client";

import type { Map as MlMap, MapSourceDataEvent } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { LatLon } from "@/lib/geo";
import { frameBudget } from "@/lib/map/frame-budget";
import { anyNear, clearOf, LAND_FADE, LIGHTS_FADE, NightLand, type Town } from "@/lib/map/night-land";
import { useMapStyleStore } from "@/store/map-style-store";
import type { RadarData } from "../../radar/use-radar-data";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { PanelBoundary } from "../../ui/panel-boundary";
import { mapAlive, SLOTS, useMapContext } from "../map-context";

/** The first radar, its loop and the warnings come before this: it's asked so often whether they're all there and the map rests. */
const ASK_MS = 1_000;
/** After that a resting map is enough: the forecast's hours can take half a minute to come. */
const ASKED = 10;
const SETTLED_MS = 800;

/** A radar fainter than this can't be told from the edge of one. */
const FAINT = 0.5;

/**
 * The dark map's own night (lib/map/night-land): blue land with the lights of its towns. It comes over the black map once
 * that is there and rests, and gives way to black under every echo and wherever a warning draws, so both lie on the same
 * ground as ever. Where that can't be done, where somebody wants less motion or more contrast, or where something
 * else lies over the whole map, the land stays black.
 */
export function NightLayer({ d }: { d: RadarData }) {
  const { map, dark, satellite } = useMapContext();
  const style = useMapStyleStore((s) => s.style);
  const plainer = useMediaQuery("(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)");
  const safe = useSafeColors();
  const covered = satellite || d.living || d.layers.satellite !== "off" || d.layers.modelField !== "off" || d.layers.showWaves || d.layers.showOutlook || d.radar.snow !== "off";
  if (!map || !dark || style.land || style.terrain3d || plainer || safe || covered || d.radar.opacity < FAINT) return null;
  return (
    <PanelBoundary name="night-land">
      <Night alerts={d.alerts.map} opacity={d.radar.opacity} />
    </PanelBoundary>
  );
}

/** Where this device couldn't keep up it stays black for as long as the page is open: land that turns blue and black again would be worse than either. */
let gaveUp = false;

function Night({ alerts, opacity }: { alerts: RadarData["alerts"]["map"]; opacity: number }) {
  const { map } = useMapContext();
  const [begun, setBegun] = useState(false);
  const [slow, setSlow] = useState(gaveUp);
  const [works, setWorks] = useState(true);
  useEffect(() => {
    if (!mapAlive(map)) return;
    // A loop that plays never lets the map be "idle".
    let asked = 0;
    const timer = setInterval(() => {
      asked++;
      if (!mapAlive(map) || map.isMoving() || (asked < ASKED && !map.areTilesLoaded())) return;
      clearInterval(timer);
      setBegun(true);
    }, ASK_MS);
    return () => clearInterval(timer);
  }, [map]);
  // A map that jerks gives this up before anything that tells of weather.
  useEffect(() => (map ? frameBudget(map).join("night-land", (level) => setSlow((gaveUp ||= level === "least"))) : undefined), [map]);
  return begun && !slow && works ? <Ground alerts={alerts} opacity={opacity} broken={() => setWorks(false)} /> : null;
}

function Ground({ alerts, opacity, broken }: { alerts: RadarData["alerts"]["map"]; opacity: number; broken: () => void }) {
  const { map, baseLayers } = useMapContext();
  const [night] = useState(() => new NightLand(broken));
  useEffect(() => {
    if (!mapAlive(map)) return;
    night.attach(map, SLOTS.outlook, SLOTS.radar, SLOTS.tropical, SLOTS.warnings);
    return () => night.detach(mapAlive(map));
  }, [map, night]);
  useEffect(() => night.setOpacity(opacity), [night, opacity]);
  const areas = useMemo(() => alerts.flatMap((a) => (a.geometry ? [a.geometry] : [])), [alerts]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    const look = () => {
      if (map.getZoom() >= LAND_FADE[1]) return;
      const b = map.getBounds();
      // Other countries' come by a layer of their own (world-warnings-layer): what's drawn of it counts.
      const abroad = () => !!map.getLayer("world-fill") && map.queryRenderedFeatures({ layers: ["world-fill"] }).length > 0;
      night.setWarned(anyNear(areas, { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }) || abroad());
    };
    // They come later than the night, and are drawn a moment after they came.
    let timer: ReturnType<typeof setTimeout>;
    const came = (e: MapSourceDataEvent) => {
      if (e.sourceId !== "world-warnings" || !e.isSourceLoaded) return;
      clearTimeout(timer);
      timer = setTimeout(look, SETTLED_MS);
    };
    look();
    map.on("moveend", look);
    map.on("sourcedata", came);
    return () => {
      clearTimeout(timer);
      map.off("moveend", look);
      map.off("sourcedata", came);
    };
  }, [map, night, areas]);
  const source = baseLayers.find((l) => l["source-layer"] === "places")?.source;
  useEffect(() => {
    if (!source || !mapAlive(map)) return;
    const see = () => {
      const zoom = map.getZoom();
      if (zoom > LIGHTS_FADE[0] - 1 && zoom < LIGHTS_FADE[3]) night.setTowns(clearOf(townsIn(map, source), signsOn(map), zoom));
    };
    const came = (e: MapSourceDataEvent) => {
      if ((e.sourceId === source || SIGNS.test(e.sourceId)) && e.isSourceLoaded && e.sourceDataType !== "metadata" && !map.isMoving()) see();
    };
    // Right after a move the tiles of another zoom may still be among them, with more towns or fewer.
    let timer: ReturnType<typeof setTimeout>;
    const rested = () => {
      see();
      clearTimeout(timer);
      timer = setTimeout(see, SETTLED_MS);
    };
    rested();
    map.on("moveend", rested);
    map.on("sourcedata", came);
    return () => {
      clearTimeout(timer);
      map.off("moveend", rested);
      map.off("sourcedata", came);
    };
  }, [map, night, source]);
  return null;
}

/** Storm reports and spotters' (storm-reports-layer, reports-layer). */
const SIGNS = /^(storm|spotter)-reports$/;
const signsOn = (map: MlMap): LatLon[] =>
  ["storm-reports", "spotter-reports"].flatMap((id) => (map.getSource(id) ? map.querySourceFeatures(id) : [])).flatMap(({ geometry }) => (geometry.type === "Point" ? [{ lon: geometry.coordinates[0]!, lat: geometry.coordinates[1]! }] : []));

/** The towns in the tiles that are here, each once. */
function townsIn(map: MlMap, source: string): Town[] {
  const towns = new Map<string, Town>();
  for (const { properties: p, geometry } of map.querySourceFeatures(source, { sourceLayer: "places", filter: ["==", ["get", "kind"], "locality"] })) {
    if (geometry.type !== "Point") continue;
    const [lon, lat] = geometry.coordinates as [number, number];
    towns.set(`${p?.name}|${lat.toFixed(1)}|${lon.toFixed(1)}`, { lon, lat, people: Number(p?.population) || 1500 });
  }
  return [...towns.values()];
}
