"use client";

import { useQueries } from "@tanstack/react-query";
import type { FeatureCollection } from "geojson";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAlertText } from "@/hooks/later-queries";
import { getJson } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { type ExitFile, exitFeatures, exitSquares, exitsUrl, litRoads, type MilesFile, milesUrl, namedStretches, stateOf, warnedStates } from "@/lib/map/road-miles";
import { mapLook, wordColors } from "@/lib/map-mark-colors";
import { useMapStyleStore } from "@/store/map-style-store";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { EXITS_FROM, EXITS_SRC, exitLayers, exitText, STRETCH_SRC, stretchLayers } from "./exits-style";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";

const NONE: FeatureCollection = { type: "FeatureCollection", features: [] };
const FOR_GOOD = { staleTime: Infinity, gcTime: 10 * 60_000 } as const;

/** The squares of exits in view, once the map is near enough for them. */
function useSquares(from: number, on: boolean): readonly string[] {
  const { map } = useMapContext();
  const [seen, setSeen] = useState("");
  useEffect(() => {
    if (!mapAlive(map) || !on) return;
    const look = () => {
      if (!mapAlive(map)) return;
      const b = map.getBounds();
      setSeen(map.getZoom() < from - 0.3 ? "" : exitSquares([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]).join());
    };
    look();
    map.on("moveend", look);
    return () => void map.off("moveend", look);
  }, [map, from, on]);
  return useMemo(() => (on && seen ? seen.split(",") : []), [on, seen]);
}

/** The stretches of interstates an official warning names. */
function useStretches(open: WeatherAlert | null): FeatureCollection {
  const late = useAlertText(open && !open.description ? open : null).data;
  const text = open ? open.description || late?.alert?.description || late?.text || "" : "";
  const areas = open?.areaDesc || late?.alert?.areaDesc || "";
  const named = useMemo(() => {
    const all = namedStretches(text);
    const warned = all.length ? warnedStates(areas, late?.text ?? "") : [];
    return all.flatMap((s) => {
      const state = stateOf(s, warned);
      return state ? [{ ...s, state }] : [];
    });
  }, [text, areas, late]);
  const states = useMemo(() => [...new Set(named.map((s) => s.state))], [named]);
  const files = useQueries({
    queries: states.map((state) => ({ queryKey: ["road-miles", state] as const, queryFn: ({ signal }: { signal: AbortSignal }) => getJson<MilesFile>(milesUrl(state), { signal }), ...FOR_GOOD })),
    // Each state's own: one that doesn't come leaves the others lit.
    combine: useCallback((all: { data?: MilesFile }[]): Partial<Record<string, MilesFile>> => Object.fromEntries(all.map((q, i) => [states[i]!, q.data])), [states]),
  });
  const area = open?.geometry;
  return useMemo(() => {
    const lines = area ? states.flatMap((state) => litRoads(files[state] ?? {}, named.filter((s) => s.state === state), area)) : [];
    return lines.length ? { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: lines } }] } : NONE;
  }, [files, states, named, area]);
}

/**
 * The exits of the interstates, by the number on their sign, and the stretch between two mile markers that an open
 * warning names. Lit only where the miles are sure and the stretch lies in the warned area (lib/map/road-miles).
 */
export function ExitsLayer({ alert }: { alert: WeatherAlert | null }) {
  const { map, dark, satellite } = useMapContext();
  const colors = useMarkColors();
  const open = alert && (alert.source ?? "nws") === "nws" ? alert : null;
  const from = open ? EXITS_FROM.open : EXITS_FROM.quiet;
  const shown = useMapStyleStore((s) => s.style.roadLabels);
  const squares = useSquares(from, shown);
  const exits = useQueries({
    queries: squares.map((square) => ({ queryKey: ["exits", square] as const, queryFn: ({ signal }: { signal: AbortSignal }) => getJson<ExitFile>(exitsUrl(square), { signal }), ...FOR_GOOD })),
    combine: useCallback((all: { data?: ExitFile }[]) => exitFeatures(all.flatMap((q) => q.data ?? [])), []),
  });
  const stretch = useStretches(open);

  // Both under the map's names: the road's own sign stays readable on the line, and no town loses its name to an exit.
  useGeoJsonLayers(STRETCH_SRC, stretch, stretchLayers, SLOTS.quiet);
  const word = useT()("Exit");
  const layers = useCallback((font: string[]) => exitLayers(font), []);
  useGeoJsonLayers(EXITS_SRC, exits, layers, SLOTS.quiet);
  useEffect(() => {
    if (mapAlive(map) && map.getLayer(EXITS_SRC)) map.setLayerZoomRange(EXITS_SRC, from, 24);
  }, [map, from]);
  useEffect(() => {
    if (mapAlive(map) && map.getLayer(EXITS_SRC)) map.setLayoutProperty(EXITS_SRC, "text-field", exitText(word));
  }, [map, word]);

  const { text, halo } = wordColors(mapLook({ dark, satellite }), colors);
  useEffect(() => {
    if (!mapAlive(map)) return;
    for (const [layer, property, value] of [[EXITS_SRC, "text-color", text], [EXITS_SRC, "text-halo-color", halo], ["warned-stretch", "line-color", text], ["warned-stretch-edge", "line-color", halo]] as const)
      if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
  }, [map, text, halo]);
  return null;
}
