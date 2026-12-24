"use client";

import type { AddLayerObject, FilterSpecification, GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { placeById, rememberPlaces } from "@/lib/place-signs";
import { PLACES_CREDIT, placesIn, type PlaceKind, type StormPlace } from "@/lib/places/places";
import { useAppStore } from "@/store/app-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, SLOTS, useMapContext } from "../map-view";
import {
  AIRPORT_SIGNS,
  airportNameLayers,
  apart,
  HIT_NEAR,
  HOSPITAL_GROUPS,
  HOSPITAL_HIT_NEAR,
  HOSPITAL_HIT_WIDE,
  HOSPITAL_SIGNS,
  HOSPITAL_SOURCE,
  hospitalHitLayer,
  hospitalLayers,
  hospitalRoomLayer,
  HOSPITALS_SRC,
  isSignKind,
  PLACE_SIGNS,
  SELECTED_SIGN,
  selectedSignLayers,
  SIGN_HIT_NEAR,
  SIGN_HIT_WIDE,
  SIGN_KINDS,
  SIGN_PIXELS,
  SIGN_SELECTED_SRC,
  signFeature,
  signHitLayer,
  signImage,
  signImageId,
  signLayers,
  SIGNS_SRC,
  signsFrom,
  wideReach,
  withoutSigned,
} from "./signs-style";
import { useLayerClick } from "./use-layer-click";

/** The map has to rest this long before places are asked for. */
const REST_MS = 250;
/** More places than this and those from elsewhere are let go. */
const MOST = 12_000;
const NONE: readonly StormPlace[] = [];
const DRAWN = [HOSPITAL_GROUPS, HOSPITAL_SIGNS, AIRPORT_SIGNS, PLACE_SIGNS, SELECTED_SIGN];

type View = [west: number, south: number, east: number, north: number];
const viewOf = (map: MlMap): View => {
  const b = map.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
};
const covers = (a: View, b: View) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];

/** The places around where the map has been, from the zoom where one of the chosen kinds shows. Farther out nothing is asked for. */
function usePlacesOnMap(map: MlMap | null, from: number): readonly StormPlace[] {
  const [places, setPlaces] = useState(NONE);
  const known = useRef(new Map<string, StormPlace>());
  useEffect(() => {
    if (!mapAlive(map)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asking: AbortController | null = null;
    let have: View | null = null;
    const load = async () => {
      const view = viewOf(map);
      if (map.getZoom() < from || (have && covers(have, view))) return;
      const ctl = (asking = new AbortController());
      const got = await placesIn(view, ctl.signal).catch(() => null);
      // No answer: what's there stays, and the next move asks again.
      if (!got || ctl.signal.aborted) return;
      have = view;
      const fresh = got.filter((p) => isSignKind(p.kind) && !known.current.has(p.id));
      if (!fresh.length) return;
      rememberPlaces(fresh);
      if (known.current.size + fresh.length > MOST) known.current = new Map(got.filter((p) => isSignKind(p.kind)).map((p) => [p.id, p]));
      else for (const p of fresh) known.current.set(p.id, p);
      setPlaces([...known.current.values()]);
    };
    const soon = () => {
      clearTimeout(timer);
      asking?.abort();
      timer = setTimeout(() => mapAlive(map) && void load(), REST_MS);
    };
    soon();
    map.on("moveend", soon);
    return () => {
      clearTimeout(timer);
      asking?.abort();
      map.off("moveend", soon);
    };
  }, [map, from]);
  return places;
}

/**
 * Signs of hospitals, airports, schools, homes for the elderly and mobile home parks, above the radar and under the
 * warnings and everything a storm draws. They thin out where they'd pile up and leave the place names their room, but a
 * hospital always shows. The open one is ringed.
 */
export function SignsLayer({ kinds, selectedId, onSelect }: { kinds: readonly PlaceKind[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const { map, font, dark, satellite, baseLayers } = useMapContext();
  const look = dark || satellite ? "night" : "day";
  // Their dots stand at the same spots.
  const raised = useAppStore((s) => s.radar.showAviation);
  const key = kinds.join();
  const chosen = useMemo(() => SIGN_KINDS.filter((k) => key.split(",").includes(k)), [key]);
  const places = usePlacesOnMap(map, signsFrom(chosen));
  const hospitals = useMemo(() => apart(places.filter((p) => p.kind === "hospital")), [places]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const k of SIGN_KINDS) {
      const id = signImageId(k, look);
      const image = map.hasImage(id) ? null : signImage(k, look);
      if (image) map.addImage(id, image, { pixelRatio: SIGN_PIXELS });
    }
    const empty = { type: "geojson" as const, data: { type: "FeatureCollection" as const, features: [] } };
    // MapLibre lists it only while a sign's layer is on screen.
    map.addSource(SIGNS_SRC, PLACES_CREDIT ? { ...empty, attribution: PLACES_CREDIT } : empty);
    map.addSource(HOSPITALS_SRC, { ...empty, ...HOSPITAL_SOURCE, ...(PLACES_CREDIT && { attribution: PLACES_CREDIT }) });
    map.addSource(SIGN_SELECTED_SRC, empty);
    const add = (layers: AddLayerObject[], before: string) => layers.map((l) => (map.addLayer(l, before), l.id));
    const withHospitals = chosen.includes("hospital");
    const ids = [
      ...add([...signLayers(font, look, chosen, raised, wideReach()), ...(withHospitals ? hospitalLayers(font, look, wideReach()) : []), ...selectedSignLayers(font, look, raised)], SLOTS.signs),
      // Over the areas of warnings and watches, under every mark of a storm.
      ...add([signHitLayer(chosen, raised), ...(withHospitals ? [hospitalHitLayer(), hospitalRoomLayer(font, look)] : [])], SLOTS.tracks),
    ];
    return () => {
      if (!mapAlive(map)) return;
      for (const id of ids) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of [SIGNS_SRC, HOSPITALS_SRC, SIGN_SELECTED_SRC]) if (map.getSource(id)) map.removeSource(id);
    };
  }, [map, font, look, chosen, raised]);

  // After the layers are made anew their sources are empty: the same things again that made them so.
  useEffect(() => {
    if (!mapAlive(map)) return;
    const put = (id: string, of: readonly StormPlace[]) => (map.getSource(id) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: of.map(signFeature) });
    put(SIGNS_SRC, places.filter((p) => p.kind !== "hospital"));
    put(HOSPITALS_SRC, hospitals);
  }, [map, places, hospitals, font, look, chosen, raised]);
  useEffect(() => {
    if (!mapAlive(map)) return;
    // Where its sign stands, which may be a little beside its point.
    const open = selectedId ? (hospitals.find((p) => p.id === selectedId) ?? placeById(selectedId)) : undefined;
    const shown = open && isSignKind(open.kind) && chosen.includes(open.kind);
    (map.getSource(SIGN_SELECTED_SRC) as GeoJSONSource | undefined)?.setData({ type: "FeatureCollection", features: shown ? [signFeature(open)] : [] });
  }, [map, selectedId, hospitals, font, look, chosen, raised]);

  // The base map names airports too. Whatever makes its layer anew (BasemapStyle, which comes first) runs this again.
  const { poiLabels, labelSize } = useMapStyleStore((s) => s.style);
  const airports = useMemo(() => (chosen.includes("airport") ? places.filter((p) => p.kind === "airport" && p.name).map((p): [number, number] => [p.lon, p.lat]) : []), [chosen, places]);
  const signed = useMemo(() => JSON.stringify(airports), [airports]);
  useEffect(() => {
    const at = JSON.parse(signed) as [number, number][];
    if (!mapAlive(map) || !at.length) return;
    const before = new Map<string, FilterSpecification | undefined>();
    for (const id of airportNameLayers(baseLayers)) {
      if (!map.getLayer(id)) continue;
      const filter = map.getFilter(id) ?? undefined;
      before.set(id, filter);
      map.setFilter(id, withoutSigned(filter, at));
    }
    return () => {
      if (mapAlive(map)) for (const [id, filter] of before) if (map.getLayer(id)) map.setFilter(id, filter ?? null);
    };
  }, [map, baseLayers, signed, poiLabels, labelSize, dark, satellite, font]);

  useLayerClick([SIGN_HIT_NEAR, HOSPITAL_HIT_NEAR, ...DRAWN, SIGN_HIT_WIDE, HOSPITAL_HIT_WIDE], (e) => {
    if (!mapAlive(map)) return false;
    // On the sign or its name itself, else the nearest one drawn within reach. One that had no room can't be meant.
    const on = map.queryRenderedFeatures(e.point, { layers: DRAWN });
    const reach = e.features?.some((f) => f.layer.id === SIGN_HIT_NEAR || f.layer.id === HOSPITAL_HIT_NEAR) ? HIT_NEAR : wideReach();
    const { x, y } = e.point;
    const around = on.length ? on : map.queryRenderedFeatures([[x - reach, y - reach], [x + reach, y + reach]], { layers: DRAWN });
    let best: { id: string; d: number; group?: { id: number; at: [number, number] } } | null = null;
    for (const f of around) {
      if (f.geometry.type !== "Point") continue;
      const at = f.geometry.coordinates as [number, number];
      const p = map.project(at);
      const d = Math.hypot(p.x - x, p.y - y);
      if (!best || d < best.d) best = { id: String(f.properties.id), d, ...(f.properties.cluster && { group: { id: Number(f.properties.cluster_id), at } }) };
    }
    if (!best) return false;
    const { group } = best;
    if (!group) return onSelect(best.id);
    // Several hospitals in one sign: closer, until each has its own.
    void (map.getSource(HOSPITALS_SRC) as GeoJSONSource).getClusterExpansionZoom(group.id).then(
      (zoom) => mapAlive(map) && map.easeTo({ center: group.at, zoom: zoom + 0.2 }),
      () => {},
    );
  });
  return null;
}
