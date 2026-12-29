"use client";

import { useMemo } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { preloadPart, usePart } from "@/hooks/use-part";
import type { DressedStyle, NamedPlace } from "@/lib/map/dress";
import { stands } from "@/lib/map/stands";
import { placeLabel, type StormMark } from "@/lib/map-marks";
import { calmRotations, type CalmMap } from "@/lib/radar/calm";
import { FAMILIES } from "@/lib/radar/products";
import { tvsCells, type TvsDetection } from "@/lib/tvs-marks";
import type { paleOnes } from "@/lib/tvs-warned";
import { useAppStore } from "@/store/app-store";
import { useMapStyleStore } from "@/store/map-style-store";
import type { Map as MlMap } from "maplibre-gl";
import { radarMap } from "./radar-map-code";
import type { RadarData } from "./use-radar-data";

// What the radar's map and the picture before it (./stand-in) both have to say the same way.

/** A map that's made, and its style once that's here. */
export interface MadeMap {
  map: MlMap;
  dressed: DressedStyle | null;
}

/** The zoom a place opens at: closer on one radar than on the whole country's. */
export const openingZoom = (d: RadarData) => (d.product.isSite ? 7.5 : 6);

/** The scan's tiles as they are, for one radar's velocity and such, or when the smoothing is off. */
export const isCrisp = ({ product, radar }: RadarData) => (FAMILIES[product.family].crisp && product.isSite) || !radar.smooth;

const NO_MARKS: readonly StormMark[] = [];
const NO_ROTATIONS: readonly TvsDetection[] = [];

/** The arrows are projected tracks too: "Projected storm tracks" in Layers hides both. */
export const marksOf = (d: RadarData, opening: OpeningModel | null, broadcasting = false): readonly StormMark[] => (broadcasting || !d.radar.showTracks ? NO_MARKS : (opening?.marks ?? NO_MARKS));
export const arrowsOf = (marks: readonly StormMark[]) => new Set(marks.flatMap((m) => m.cell ?? []));

/** Not a part of the page but a sum, needed only with a small triangle: which of them are. Late, and all are large until it's here. */
const pale = (() => import("@/lib/tvs-warned").then((m) => m.paleOnes)) as unknown as () => Promise<React.ComponentType>;

/** The storms with rotation. On air they're part of the picture's own marks (AirMarks), in the picture's own size. */
export function useRotations({ layers, cellList, cells, lsrList, posts, now, alerts: { all } }: RadarData, opening: OpeningModel | null, calm: CalmMap | null, arrows: ReadonlySet<string>, broadcasting = false): readonly TvsDetection[] {
  const { Part } = usePart(pale, cellList.some((c) => c.small));
  const palest = Part as unknown as typeof paleOnes | undefined;
  const made = cells.data?.updated;
  const lines = opening?.tracks;
  const lead = opening?.opening.storm;
  return useMemo(() => {
    if (!layers.showTvs || broadcasting) return NO_ROTATIONS;
    const tvs = tvsCells(cellList);
    const found = palest ? palest(tvs, all, [...lsrList, ...posts], { lines, lead }, made, now) : tvs;
    return calm ? calmRotations(found, calm, arrows) : found;
  }, [layers.showTvs, broadcasting, cellList, palest, made, now, all, lsrList, posts, lines, lead, calm, arrows]);
}

/**
 * Whether a picture stands in for the map until that has drawn something. What others are watching changes by itself as
 * little as possible, the archive has its times to wait for, and the satellite map has no land to draw: they open as they
 * are. A map that opens tilted has none either: the picture is flat. `zoom`: the one it opens at, if not the place's.
 */
export function useStandsIn(d: RadarData, zoom = openingZoom(d), broadcasting = false): boolean {
  const { archived, radar } = d;
  const flat = !useMapStyleStore((s) => stands(s.style, zoom));
  return flat && !broadcasting && !archived && !radar.satelliteMap;
}

/** The page waits this long at most for the map's code when no picture will stand in: on a slow line what the page asks for would share it with that file. */
const MAP_WITH_PAGE_MS = 8_000;
/**
 * Before the page is put together: without a picture the map is what shows a warning's outline, so its code starts first
 * and both are drawn in one go. One after the other, the outline came half a second later on a slow phone.
 */
export async function mapBeforePage(): Promise<void> {
  if (!stands(useMapStyleStore.getState().style, 0) && !useAppStore.getState().radar.satelliteMap) return;
  await Promise.race([preloadPart(radarMap), new Promise((ok) => setTimeout(ok, MAP_WITH_PAGE_MS))]);
}

/** The place whose name the marker carries. */
export function useTown({ loc }: RadarData, broadcasting = false): NamedPlace | null {
  const { name, lat, lon } = loc;
  return useMemo(() => (broadcasting || !placeLabel(name) ? null : { name, lat, lon }), [broadcasting, name, lat, lon]);
}
