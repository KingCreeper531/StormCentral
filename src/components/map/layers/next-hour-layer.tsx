"use client";

import type { ExpressionSpecification, Map as MlMap } from "maplibre-gl";
import type { Position } from "geojson";
import { useEffect, useMemo, useState } from "react";
import { useForecast } from "@/hooks/queries";
import type { BBox, LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { around, edgesFor, NO_EDGES, reaches, CIRCLE_PX, type EdgeKind, type WordRoom } from "@/lib/next-hour/edges";
import { maySnow } from "@/lib/next-hour/words";
import type { NextHourKind } from "@/lib/next-hour/next-hour";
import { mapAlive, SLOTS, useMapContext } from "../map-context";
import { useGeoJsonLayers } from "./use-geojson-source";

const SRC = "next-hour";
const STRIPES = "next-hour-stripes";
/** Dots for likely, thick dashes for very likely: never solid, as an official warning's edge is. */
const EDGES = { likely: { width: 3.5, dash: [0.01, 2.1], cap: "round", tint: 0.16 }, very: { width: 4.5, dash: [2, 0.8], cap: "butt", tint: 0.3 } } as const;

/** Where it has no estimate, for want of radar: a wide hatching, so that nobody takes it for dry. */
function stripes(ink: string): ImageData | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 24;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.strokeStyle = ink;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 2;
  for (const x of [-24, 0, 24]) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x + 24, 0);
    ctx.stroke();
  }
  return ctx.getImageData(0, 0, 24, 24);
}

/** The words on the map: their size, how wide a line of them may get, and a line's height, in pixels. */
const WORD = { size: 15, em: 7, line: 18 } as const;
/** How much room a word takes, broken into lines as MapLibre does it. A little more than less. */
function sizeOf(word: string): [number, number] {
  const wide = (s: string) => s.length * WORD.size * 0.64;
  const lines: string[] = [];
  for (const part of word.split(" ")) {
    const longer = lines.length ? `${lines.at(-1)} ${part}` : part;
    if (lines.length && wide(longer) <= WORD.size * WORD.em) lines[lines.length - 1] = longer;
    else lines.push(part);
  }
  return [Math.max(...lines.map(wide)) + 8, lines.length * WORD.line + 6];
}

/** The parts of the map under cards, buttons, bars and the places' names. */
function coveredOn(map: MlMap): BBox[] {
  const container = map.getContainer();
  const base = container.getBoundingClientRect();
  const box = (left: number, top: number, right: number, bottom: number): BBox[] => {
    if (right <= left || bottom <= top || right < 0 || left > base.width || bottom < 0 || top > base.height) return [];
    const [a, b] = [map.unproject([left, top]), map.unproject([right, bottom])];
    return [{ west: a.lng, north: a.lat, east: b.lng, south: b.lat }];
  };
  // A warning's or watch's bar at the edge isn't marked as lying over the map, but the camera keeps clear of it.
  // (Where it doesn't move for it, the page still knows how tall it is: modes/severe-mode.)
  const { top = 0, bottom = 0, left = 0, right = 0 } = map.getPadding();
  const slab = parseFloat(getComputedStyle(container).getPropertyValue("--slab-h")) || 0;
  return [
    ...box(0, 0, base.width, Math.max(top, slab)),
    ...box(0, base.height - bottom, base.width, base.height),
    ...box(0, 0, left, base.height),
    ...box(base.width - right, 0, base.width, base.height),
    ...[...document.querySelectorAll("[data-map-overlay]"), ...container.querySelectorAll("[data-map-name]")].flatMap((el) => {
      const r = el.getBoundingClientRect();
      return r.width && r.height ? box(r.left - base.left, r.top - base.top, r.right - base.left, r.bottom - base.top) : [];
    }),
  ];
}

/** Beside and inside an official warning everything of this is faint: the warning has to stand out. */
const faint = (opacity: number): ExpressionSpecification => ["case", ["==", ["get", "soft"], true], opacity * 0.35, opacity];

const only = (kind: EdgeKind): ExpressionSpecification => ["all", ["==", ["get", "kind"], kind], ["!=", ["geometry-type"], "Point"]];

/**
 * The chance of rain or storms within the next hour as edges over the radar, whose colours stay as they are: a line
 * of dots around "likely", thick dashes around "very likely", a tinted band on their inner side, and the words inside. Where
 * it's likely nearly everywhere, only what is less likely is marked, by what neither of these has: a thin gray line and a
 * dimmed inside. Under every
 * warning, and faint beside one. "Maybe" has no line (only a small storm's circle): the sentence for the place says it.
 */
export function NextHourLayer({ cells, kind, view, shown, avoid, warnings, outlines, now }: { cells: Uint8Array; kind: NextHourKind; view: BBox | null; /** Not over a picture of the past. */ shown: boolean; /** Marks that no word should lie on. */ avoid: readonly LatLon[]; /** The warnings' outlines, and other products'. */ warnings: readonly Position[][]; outlines: readonly Position[][]; now: number }) {
  const { map, dark, satellite } = useMapContext();
  const t = useT();
  const temp = useForecast().data?.current.temp;
  const cold = maySnow(temp, now);
  // `kind` counts when it's made: its parent makes a new one for the other (key).
  // A move can go past what was drawn before it ends, and a missing line would look like "not likely".
  const [moved, setMoved] = useState<{ from: BBox | null; to: BBox } | null>(null);
  const drawn = useMemo(() => (moved && moved.from === view ? moved.to : view) && around((moved && moved.from === view ? moved.to : view)!), [moved, view]);
  useEffect(() => {
    if (!mapAlive(map) || !drawn) return;
    const onMove = () => {
      const b = map.getBounds();
      const to = { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() };
      if (!reaches(drawn, to)) setMoved({ from: view, to });
    };
    map.on("move", onMove);
    return () => void map.off("move", onMove);
  }, [map, drawn, view]);

  const ink = dark || satellite ? "#f4f6fb" : "#1b2230";
  const halo = dark || satellite ? "#05070c" : "#ffffff";
  const gray = dark || satellite ? "#aab1bf" : "#4f5663";
  const words = useMemo((): Partial<Record<EdgeKind | "lone", string>> => {
    const [likely, very] = cold
      ? kind === "rain" ? [t("Rain or snow likely"), t("Rain or snow very likely")] : [t("Heavy rain or snow likely"), t("Heavy rain or snow very likely")]
      : kind === "rain" ? [t("Rain likely"), t("Rain very likely")] : [t("Storms likely"), t("Storms very likely")];
    return { likely, very, dry: t("Less likely"), unknown: t("No estimate here") };
  }, [kind, cold, t]);
  // The cards over the map grow and go with what they say.
  const [covered, setCovered] = useState<readonly BBox[]>([]);
  useEffect(() => {
    if (!mapAlive(map) || !shown) return;
    const look = () => {
      if (!mapAlive(map)) return;
      const next = coveredOn(map);
      setCovered((had) => (JSON.stringify(had) === JSON.stringify(next) ? had : next));
    };
    const first = requestAnimationFrame(look);
    const watch = new ResizeObserver(look);
    // The bar comes with its warning, and the camera may or may not move for it.
    map.on("moveend", look);
    map.on("idle", look);
    for (const el of document.querySelectorAll("[data-map-overlay]")) watch.observe(el);
    return () => {
      cancelAnimationFrame(first);
      watch.disconnect();
      map.off("moveend", look);
      map.off("idle", look);
    };
  }, [map, shown, drawn, cells]);
  const room = useMemo((): WordRoom => ({ sizes: Object.fromEntries(Object.entries(words).map(([k, word]) => [k, sizeOf(word)])), covered, warnings, outlines }), [words, covered, warnings, outlines]);
  const edges = useMemo(() => (shown && drawn ? edgesFor(cells, kind, drawn, map?.getContainer().clientWidth, avoid, room) : NO_EDGES), [map, cells, kind, drawn, shown, avoid, room]);
  const data = useMemo(() => ({ ...edges, features: edges.features.map((f) => ({ ...f, properties: { ...f.properties, word: words[f.properties.kind] ?? "", ink, halo, gray } })) }), [edges, words, ink, halo, gray]);

  useEffect(() => {
    if (!mapAlive(map)) return;
    const image = stripes(ink);
    if (!image) return;
    if (map.hasImage(STRIPES)) map.updateImage(STRIPES, image);
    else map.addImage(STRIPES, image, { pixelRatio: 2 });
  }, [map, ink]);

  useGeoJsonLayers(
    SRC,
    data,
    (font) => [
      { id: "next-hour-unknown", type: "fill", source: SRC, filter: only("unknown"), paint: { "fill-pattern": STRIPES, "fill-antialias": false } },
      { id: "next-hour-dry", type: "fill", source: SRC, filter: ["all", ["==", ["get", "kind"], "dry"], ["==", ["geometry-type"], "Polygon"]], paint: { "fill-color": ["get", "gray"], "fill-opacity": 0.52, "fill-antialias": false } },
      ...([["halo", 4.5], ["gray", 2]] as const).map(([color, width]) => ({
        id: `next-hour-dry-${color}`,
        type: "line" as const,
        source: SRC,
        filter: ["all", ["==", ["get", "kind"], "dry"], ["==", ["geometry-type"], "LineString"]] as ExpressionSpecification,
        layout: { "line-join": "round" as const },
        paint: { "line-color": ["get", color] as ExpressionSpecification, "line-width": width, "line-opacity": faint(1) },
      })),
      ...(["likely", "very"] as const).flatMap((k) => {
        const { width, dash, cap, tint } = EDGES[k];
        return [
          // A plain band on the inner side tells which one is meant.
          { id: `next-hour-tint-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const }, paint: { "line-color": ["get", "ink"] as ExpressionSpecification, "line-width": 10, "line-offset": 7, "line-opacity": faint(tint) } },
          { id: `next-hour-halo-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const, "line-cap": cap }, paint: { "line-color": ["get", "halo"] as ExpressionSpecification, "line-width": width + 3, "line-opacity": faint(1), ...(k === "likely" && { "line-dasharray": [0.01, (dash[1] * width) / (width + 3)] }) } },
          { id: `next-hour-line-${k}`, type: "line" as const, source: SRC, filter: only(k), layout: { "line-join": "round" as const, "line-cap": cap }, paint: { "line-color": ["get", "ink"] as ExpressionSpecification, "line-width": width, "line-opacity": faint(1), "line-dasharray": [...dash] } },
        ];
      }),
      ...([[5, "halo"], [2, "ink"]] as const).map(([width, color]) => ({
        id: `next-hour-lone-${color}`,
        type: "circle" as const,
        source: SRC,
        filter: ["==", ["get", "kind"], "lone"] as ExpressionSpecification,
        paint: { "circle-radius": CIRCLE_PX / 2, "circle-color": "transparent", "circle-stroke-color": ["get", color] as ExpressionSpecification, "circle-stroke-width": width, "circle-stroke-opacity": faint(1) },
      })),
      {
        id: "next-hour-words",
        type: "symbol",
        source: SRC,
        filter: ["all", ["==", ["geometry-type"], "Point"], ["!=", ["get", "kind"], "lone"]],
        layout: { "text-field": ["get", "word"], "text-font": font, "text-size": WORD.size, "text-max-width": WORD.em, "text-padding": 2 },
        paint: { "text-color": ["get", "ink"], "text-halo-color": ["get", "halo"], "text-halo-width": 2.2 },
      },
    ],
    SLOTS.streets,
  );
  return null;
}
