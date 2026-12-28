"use client";

import type { FeatureCollection } from "geojson";
import { useEffect, useMemo } from "react";
import { useFormat } from "@/hooks/use-format";
import { reportMagnitude, type ReportGroup } from "@/lib/feeds/report-words";
import type { LatLon } from "@/lib/geo";
import type { StormReport, StormReportKind } from "@/lib/feeds/storm-reports";
import type { StormMark } from "@/lib/map-marks";
import { groupCount, groupReports, standAside, type MapReport } from "@/lib/map-reports";
import { REPORT_GLYPH } from "@/lib/report-glyphs";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { ensureRing, ensureSmallSquares, ensureTiles, smallSquareId, tileId, type TileSpec } from "./mark-images";
import { NO_STORMS, stormLines, useGroupZoom, useReportMarks } from "./report-marks";
import { REPORT_SRC_KIND, reportSquares, reportTileLayers } from "./report-style";
import { useGeoJsonLayers } from "./use-geojson-source";
import { useMarkColors } from "./use-mark-colors";

const SRC = "storm-reports";
const NO_ROTATIONS: readonly LatLon[] = [];

/**
 * Report colours, on the small squares of a map zoomed out and in lists. They
 * follow the SPC storm-report map where a convention exists (tornado red, hail
 * green, wind blue), each in a black edge so they read on any basemap. Zoomed
 * in, a report is a tile with a sign instead (lib/map-reports):
 *
 * | kind               | colour    | small mark                                   |
 * |--------------------|-----------|----------------------------------------------|
 * | tornado, waterspout| `#ff453a` | filled red square                            |
 * | funnel cloud       | `#ff453a` | hollow red square (no ground contact)        |
 * | hail               | `#4cd964` | green                                        |
 * | wind gust, damage  | `#4d8dff` | blue                                         |
 * | flood, heavy rain  | `#1f9e74` | dark green (NWS flood products are green)    |
 * | snow, sleet, ice   | `#9fd6ff` | light blue                                   |
 * | other              | `#9aa0a6` | grey                                         |
 *
 * Selection is a light ring in a dark one, never the accent (too close to wind).
 */
export const REPORT_COLORS: Record<StormReportKind, string> = {
  tornado: "#ff453a",
  funnel: "#ff453a",
  hail: "#4cd964",
  wind: "#4d8dff",
  "wind-damage": "#4d8dff",
  flood: "#1f9e74",
  rain: "#1f9e74",
  snow: "#9fd6ff",
  other: "#9aa0a6",
};

/** The same colours by summary bucket (see `reportGroup`). */
export const REPORT_GROUP_COLORS: Record<ReportGroup, string> = {
  tornado: REPORT_COLORS.tornado,
  hail: REPORT_COLORS.hail,
  wind: REPORT_COLORS.wind,
  flood: REPORT_COLORS.flood,
  other: REPORT_COLORS.other,
};

/** Paint order: the most dangerous kinds on top. */
const RANK: Record<StormReportKind, number> = { tornado: 8, funnel: 7, hail: 6, "wind-damage": 5, wind: 5, flood: 4, rain: 3, snow: 2, other: 1 };

/** Significant severe (SPC): hail ≥ 2" (50.8 mm), wind ≥ 65 kt (33.4 m/s); tornadoes always. */
const SIG_HAIL_MM = 50.8;
const SIG_WIND_MS = 33.4;

/** One report as a mark: what's drawn, and what its group shows if it ends up standing for one. */
interface Mark extends MapReport {
  kind: StormReportKind;
  sig: boolean;
  /** 0 for a fresh report, 1 at the end of the window. */
  age: number;
  /** An hour old: it no longer says where the storm is (use-layer-click). */
  old: boolean;
  /** "2.00 in", "63 mph", or nothing. */
  label: string;
  size: number;
}

/**
 * Official NWS local storm reports, as squares: small ones in the hazard's colour from far away, dark tiles with the
 * hazard's sign from zoom 7, where reports of one kind that would cover each other become one tile with a count.
 * Larger for tornadoes and significant hail or wind, fading with age over the window. Hail sizes and wind speeds
 * stand beside the tiles from zoom 8. A tap opens the report; further taps on a tile with a count go through its reports.
 */
export function StormReportsLayer({
  reports,
  now,
  selectedId,
  onSelect,
  hours = 6,
  storms = NO_STORMS,
  rotations = NO_ROTATIONS,
}: {
  reports: StormReport[];
  now: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Length of the report window; reports fade over it. */
  hours?: number;
  /** The storm arrows on the map (StormMarksLayer): tiles step out from under them. */
  storms?: readonly StormMark[];
  /** Where a radar detected rotation (TvsLayer): tiles step out from under those triangles. */
  rotations?: readonly LatLon[];
}) {
  const fmt = useFormat();
  const { map } = useMapContext();
  const colors = useMarkColors();
  const zoom = useGroupZoom(map);

  const marks = useMemo<Mark[]>(() => {
    const windowMin = Math.max(1, hours) * 60;
    return reports.map((r) => {
      const ageMin = Math.max(0, (now - Date.parse(r.time)) / 60_000);
      const age = Number.isFinite(ageMin) ? Math.min(1, ageMin / windowMin) : 1;
      const m = reportMagnitude(r);
      const wind = r.kind === "wind" || r.kind === "wind-damage";
      const size = r.kind === "hail" && m?.kind === "length" ? m.mm : wind && m?.kind === "speed" ? m.ms : 0;
      return {
        id: r.id,
        lat: r.lat,
        lon: r.lon,
        glyph: REPORT_GLYPH[r.kind] ?? REPORT_GLYPH.other,
        kind: r.kind,
        sig: r.kind === "tornado" || (r.kind === "hail" && size >= SIG_HAIL_MM) || (wind && size >= SIG_WIND_MS),
        // Newer reports of the same kind paint above older ones.
        z: (RANK[r.kind] ?? 0) * 10 + (1 - age) * 9,
        age,
        old: ageMin >= 60,
        label: !size ? "" : wind ? fmt.wind(size) : fmt.precip(size),
        size,
      };
    });
  }, [reports, now, hours, fmt]);

  const lines = useMemo(() => stormLines(storms, now), [storms, now]);
  const tiles = useMemo(() => {
    const byId = new Map(marks.map((m) => [m.id, m]));
    return groupReports(marks, zoom).map(({ top, ids }) => {
      const all = ids.map((id) => byId.get(id)!);
      const spec: TileSpec = { shape: "square", glyph: top.glyph, count: groupCount(ids.length) };
      // A group shows its worst: the largest hail or strongest gust under it.
      const worst = all.reduce((a, b) => (b.size > a.size ? b : a));
      return { top, ids, all, spec, label: worst.label, sig: all.some((m) => m.sig), at: standAside(top, zoom, { lines, points: rotations }) };
    });
  }, [marks, zoom, lines, rotations]);

  // The images the features below ask for, before they ask (effects run in order).
  useEffect(() => {
    if (!mapAlive(map)) return;
    ensureSmallSquares(map, marks.map((m) => ({ color: REPORT_COLORS[m.kind] ?? REPORT_COLORS.other, hollow: m.kind === "funnel" })));
    ensureTiles(map, tiles.map((g) => g.spec), colors);
    ensureRing(map, "square", colors);
  }, [map, marks, tiles, colors]);

  const data = useMemo<FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: [
        ...marks.map((m) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [m.lon, m.lat] },
          properties: {
            kind: REPORT_SRC_KIND.one,
            id: m.id,
            ids: JSON.stringify([m.id]),
            icon: smallSquareId(REPORT_COLORS[m.kind] ?? REPORT_COLORS.other, m.kind === "funnel"),
            scale: m.sig ? 1.3 : 0.9,
            z: m.z,
            opacity: 1 - 0.65 * m.age,
            old: m.old,
          },
        })),
        ...tiles.map(({ top, ids, all, spec, label, sig, at }) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [at.lon, at.lat] },
          properties: { kind: REPORT_SRC_KIND.tile, id: top.id, ids: JSON.stringify(ids), icon: tileId(spec), scale: sig ? 1.15 : 1, z: top.z, opacity: 1 - 0.45 * top.age, label, old: all.every((m) => m.old) },
        })),
      ],
    }),
    [marks, tiles],
  );

  useGeoJsonLayers(
    SRC,
    data,
    (font) => [reportSquares("lsr-dot", SRC), ...reportTileLayers("lsr", SRC, "square", font)],
    SLOTS.stormReports,
  );
  useReportMarks("lsr", ["lsr-dot", "lsr-tile"], selectedId, onSelect);
  return null;
}
