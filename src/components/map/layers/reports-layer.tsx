"use client";

import type { FeatureCollection } from "geojson";
import { useEffect, useMemo } from "react";
import { CATEGORIES, type PostDto } from "@/lib/community";
import type { LatLon } from "@/lib/geo";
import type { StormMark } from "@/lib/map-marks";
import { groupCount, groupReports, standAside, type MapReport } from "@/lib/map-reports";
import { POST_GLYPH } from "@/lib/report-glyphs";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { ensureRing, ensureTiles, tileId, type TileSpec } from "./mark-images";
import { NO_STORMS, stormLines, useGroupZoom, useReportMarks } from "./report-marks";
import { postDots, REPORT_SRC_KIND, reportTileLayers } from "./report-style";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";

const SRC = "spotter-reports";
const NONE: readonly LatLon[] = [];
/** Posts fade over six hours. */
const FADE_MIN = 360;

interface Mark extends MapReport {
  color: string;
  severity: number;
  /** Minutes since it was posted. */
  ageMin: number;
  confirmed: boolean;
}

/**
 * Spotter posts, always round so they can't pass for official reports: small dots in the category's colour from far
 * away, with a ring that fades out over six hours; from zoom 7 light discs with the category's sign, larger the more
 * severe, with a stronger ring once other people confirmed them. A tap opens the post; further taps on a disc with a
 * count go through its posts.
 */
export function ReportsLayer({
  posts,
  now,
  onSelect,
  selectedId = null,
  storms = NO_STORMS,
  official = NONE,
  rotations = NONE,
}: {
  posts: PostDto[];
  now: number;
  onSelect: (id: string) => void;
  selectedId?: string | null;
  /** The storm arrows on the map (StormMarksLayer): discs step out from under them. */
  storms?: readonly StormMark[];
  /** The official reports on the map (StormReportsLayer): a post never covers one. */
  official?: readonly LatLon[];
  /** Where a radar detected rotation (TvsLayer): discs step out from under those triangles. */
  rotations?: readonly LatLon[];
}) {
  const { map } = useMapContext();
  const colors = useMarkColors();
  const zoom = useGroupZoom(map);

  const marks = useMemo<Mark[]>(
    () =>
      posts.map((p) => {
        const ageMin = Math.max(0, (now - p.createdAt) / 60_000);
        return {
          id: p.id,
          lat: p.lat,
          lon: p.lon,
          glyph: POST_GLYPH[p.category] ?? POST_GLYPH.observation,
          color: CATEGORIES[p.category]?.color ?? "#94a3b8",
          severity: p.severity,
          ageMin,
          confirmed: p.verifications > 0,
          z: p.severity * 10 + 9 * Math.max(0, 1 - ageMin / FADE_MIN),
        };
      }),
    [posts, now],
  );
  const lines = useMemo(() => stormLines(storms, now), [storms, now]);
  const points = useMemo(() => [...official, ...rotations], [official, rotations]);
  const tiles = useMemo(
    () =>
      groupReports(marks, zoom).map(({ top, ids }) => {
        const spec: TileSpec = { shape: "round", glyph: top.glyph, count: groupCount(ids.length), confirmed: top.confirmed };
        return { top, ids, spec, at: standAside(top, zoom, { lines, points }) };
      }),
    [marks, zoom, lines, points],
  );
  // The images the features below ask for, before they ask (effects run in order).
  useEffect(() => {
    if (!mapAlive(map)) return;
    ensureTiles(map, tiles.map((g) => g.spec), colors);
    ensureRing(map, "round", colors);
  }, [map, tiles, colors]);

  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: [
        ...marks.map((m) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [m.lon, m.lat] },
          properties: { kind: REPORT_SRC_KIND.one, id: m.id, ids: JSON.stringify([m.id]), color: m.color, severity: m.severity, ageMin: m.ageMin, verified: m.confirmed ? 1 : 0 },
        })),
        ...tiles.map(({ top, ids, spec, at }) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [at.lon, at.lat] },
          properties: {
            kind: REPORT_SRC_KIND.tile,
            id: top.id,
            ids: JSON.stringify(ids),
            icon: tileId(spec),
            scale: 1 + 0.02 * top.severity,
            z: top.z,
            opacity: 1 - 0.45 * Math.min(1, top.ageMin / FADE_MIN),
          },
        })),
      ],
    }),
    [marks, tiles],
  );

  useGeoJsonLayers(
    SRC,
    data,
    (font) => [...postDots(SRC, FADE_MIN), ...reportTileLayers("report", SRC, "round", font)],
    SLOTS.reports,
  );
  useReportMarks("report", ["report-dot", "report-tile"], selectedId, onSelect);
  return null;
}
