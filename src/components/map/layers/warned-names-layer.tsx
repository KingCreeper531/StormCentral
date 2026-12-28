"use client";

import { useQuery } from "@tanstack/react-query";
import type { FilterSpecification } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useAlertText } from "@/hooks/later-queries";
import { getJson, qs } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import { haversineKm, type LatLon } from "@/lib/geo";
import { withoutTown } from "@/lib/map-place-label";
import { mapLook, wordColors } from "@/lib/map-mark-colors";
import { warnedStates } from "@/lib/map/road-miles";
import { layerGroup } from "@/lib/map/style";
import { calledOut as townsCalledOut } from "@/lib/path-towns";
import { nameKey } from "@/lib/place-search/text";
import { boxAround, type NamedAnswer, namedTowns, type Shown, townsOnMap, WIDEST } from "@/lib/warned-towns";
import { useMapStyleStore } from "@/store/map-style-store";
import { useStormPathStore } from "@/store/storm-path-store";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";
import { townFeatures, townLayers, WARNED_TOWNS_SRC } from "./warned-names-style";

const NONE: readonly Shown[] = [];
/** A town another part of the map names already lies this near by its reckoning. */
const SAME_TOWN_KM = 12;
/** Two of a name, both shown with their state, are nearer to each other than that. */
const OWN_KM = 3;
const sameTown = (a: Shown, b: LatLon & { name: string }) => nameKey(a.name) === nameKey(b.name) && haversineKm(a, b) < (a.label ? OWN_KM : SAME_TOWN_KM);

/** The towns an official warning names, where our own list has them. */
function useNamedTowns(a: WeatherAlert): readonly Shown[] {
  const official = (a.source ?? "nws") === "nws" && a.geometry;
  // The map's quick list has warnings without their words, and one from the archive has its whole bulletin.
  const late = useAlertText(official && !a.description ? a : null).data;
  const words = official ? a.description || late?.alert?.description || late?.text || "" : "";
  const names = useMemo(() => namedTowns(words), [words]);
  const box = useMemo(() => (a.geometry ? boxAround(a.geometry, WIDEST) : null), [a.geometry]);
  const { data } = useQuery({
    queryKey: ["places-named", box?.join(), names.join("|")] as const,
    queryFn: ({ signal }) => getJson<NamedAnswer>(`/api/places/named?${qs({ box: box!.join(), names: names.join("|") })}`, { signal }),
    enabled: !!box && names.length > 0,
    staleTime: Infinity,
  });
  const states = warnedStates(a.areaDesc || late?.alert?.areaDesc || "", late?.text ?? "").join();
  return useMemo(() => (data && a.geometry ? townsOnMap(names, data, a.geometry, states ? states.split(",") : []) : NONE), [data, names, a.geometry, states]);
}

/**
 * What an open warning names, on the map while it's open: its towns, each with a dot and its name at any zoom, over the
 * map's own names. No town is named twice: not the picked place, whose marker has its name, nor one the storm's path calls
 * out with a time (`calledOut`), and the map's own label for it goes.
 */
export function WarnedNamesLayer({ alert: a, place, calledOut }: { alert: WeatherAlert; place: LatLon & { name: string }; calledOut: boolean }) {
  const { map, baseLayers, dark, satellite, font } = useMapContext();
  const colors = useMarkColors();
  const all = useNamedTowns(a);
  const path = useStormPathStore((s) => s.towns[a.id]);
  const here = `${place.name.split(",")[0]!.trim()}|${place.lat}|${place.lon}`;
  const towns = useMemo(() => {
    const [name = "", lat, lon] = here.split("|");
    const others = [{ name, lat: Number(lat), lon: Number(lon) }, ...(calledOut && path ? townsCalledOut(path) : [])];
    return all.filter((t) => !others.some((o) => sameTown(t, o)));
  }, [all, here, calledOut, path]);

  const data = useMemo(() => townFeatures(towns), [towns]);
  useGeoJsonLayers(WARNED_TOWNS_SRC, data, townLayers, SLOTS.tracks);

  const look = mapLook({ dark, satellite });
  const { text, halo } = wordColors(look, colors);
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const [layer, property, value] of [["warned-town-dots", "circle-color", text], ["warned-town-dots", "circle-stroke-color", halo], ["warned-town-names", "text-color", text], ["warned-town-names", "text-halo-color", halo]] as const)
      if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
  }, [map, text, halo]);

  // Whatever sets the map's own names anew (BasemapStyle, the place's marker; both come first) runs this again.
  const style = useMapStyleStore((s) => s.style);
  const named = useMemo(() => JSON.stringify(towns.map((t) => [t.name, t.lat, t.lon])), [towns]);
  useEffect(() => {
    const names = JSON.parse(named) as [string, number, number][];
    if (!mapAlive(map) || !names.length) return;
    const before = new Map<string, FilterSpecification | undefined>();
    for (const l of baseLayers) {
      if (layerGroup(l) !== "placeLabels" || !map.getLayer(l.id)) continue;
      const own = map.getFilter(l.id) ?? undefined;
      let filter: unknown = own;
      for (const [name, lat, lon] of names) filter = withoutTown(filter, name, { lat, lon }) ?? filter;
      if (filter === own) continue;
      before.set(l.id, own);
      map.setFilter(l.id, filter as FilterSpecification);
    }
    return () => {
      if (mapAlive(map)) for (const [id, filter] of before) if (map.getLayer(id)) map.setFilter(id, filter ?? null);
    };
  }, [map, baseLayers, named, style, dark, satellite, font, here]);
  return null;
}
