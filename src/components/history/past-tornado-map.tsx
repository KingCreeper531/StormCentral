"use client";

import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, FilterSpecification, Map as MlMap } from "maplibre-gl";
import { useCallback, useMemo, useState } from "react";
import { dateFormat } from "@/lib/intl";
import { useT } from "@/lib/i18n/use-t";
import type { LatLon } from "@/lib/geo";
import { BLOCK_M, type PastTornado } from "@/lib/past-tornadoes/format";
import { plane } from "@/lib/past-tornadoes/line";
import { EF_DARK, EF_LIGHT, UNRATED } from "@/lib/past-tornadoes/colors";
import { beside, ratingPlaces, ribbon, timeAnchor, wholeZoom, yearPlaces, zoneOf, type Moment } from "@/lib/past-tornadoes/view";
import { useGeoJsonLayers } from "../map/layers/use-geojson-source";
import { MapView, SLOTS, useMapContext } from "../map/map-view";
import { Button } from "../ui/button";

const at = (p: LatLon): [number, number] => [p.lon, p.lat];
const none: FeatureCollection = { type: "FeatureCollection", features: [] };
const collection = (features: FeatureCollection["features"]): FeatureCollection => ({ type: "FeatureCollection", features });
const area = (ring: readonly LatLon[], properties: Record<string, unknown>): FeatureCollection["features"][number] => ({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [ring.map(at)] } });

/** A label's distance from its point, in its own letters. */
const OFF = ["match", ["get", "anchor"], "left", ["literal", [1, 0]], "right", ["literal", [-1, 0]], "top", ["literal", [0, 0.6]], "bottom", ["literal", [0, -0.6]], "top-left", ["literal", [0.4, 0.4]], "top-right", ["literal", [-0.4, 0.4]], "bottom-left", ["literal", [0.4, -0.4]], ["literal", [-0.4, -0.4]]] as unknown as [number, number];
const ANCHOR = ["get", "anchor"] as unknown as "left";
const point = (p: LatLon, properties: Record<string, unknown>): FeatureCollection["features"][number] => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: at(p) } });

function Layers({ x, moment, time, blocks }: { x: PastTornado; moment: Moment | null; time: string; blocks: boolean }) {
  const { dark } = useMapContext();
  const t = useT();
  const year = new Date(x.d[0] * 60_000).getUTCFullYear();
  const ink = dark ? "#ffffff" : "#16181b";
  const paper = dark ? "#0e0f11" : "#ffffff";
  const words = { "text-color": ink, "text-halo-color": paper, "text-halo-width": 1.8 };
  const color = ["match", ["get", "ef"], ...(dark ? EF_DARK : EF_LIGHT).flatMap((c, i) => [i, c]), UNRATED] as unknown as ExpressionSpecification;

  // Never the red of a warning in effect: these are long over.
  const warned = useMemo(() => collection(x.warnings.map((w) => area(w.ring, { name: `${t("Tornado warning")}, ${year}` }))), [x, t, year]);
  useGeoJsonLayers(
    "past-warned",
    warned,
    (font) => [
      { id: "past-warned", type: "line", source: "past-warned", paint: { "line-color": dark ? "#a8acb3" : "#5d646e", "line-width": 2, "line-dasharray": [3, 2] } },
      { id: "past-warned-name", type: "symbol", source: "past-warned", layout: { "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["get", "name"], "text-font": font, "text-size": 12, "text-offset": [0, -0.9] }, paint: words },
    ],
    SLOTS.warnings,
  );

  const found = useMemo(() => {
    if (blocks && x.path) {
      const geo = plane(x.path[0]!);
      return collection(
        (x.b ?? []).map(([i, j, ...n]) => {
          const [a, b] = [i! * BLOCK_M + 5, j! * BLOCK_M + 5];
          const side = BLOCK_M - 10;
          return area([geo.from([a, b]), geo.from([a + side, b]), geo.from([a + side, b + side]), geo.from([a, b + side]), geo.from([a, b])], { ef: n.length - 1, spot: true });
        }),
      );
    }
    const pieces = x.outlines.length ? x.outlines : ribbon(x);
    return collection(pieces.map((p) => area(p.ring, { ef: p.rating, spot: !x.outlines.length })));
  }, [x, blocks]);
  const lined = x.outlines.length > 0;
  // On the whole path the outlines are too narrow for names on their lines: there the strongest has one beside it.
  const closer = useMemo(() => (x.path ? wholeZoom(x) + 2 : 0), [x]);
  useGeoJsonLayers(
    "past-found",
    found,
    (font) => [
      { id: "past-found", type: "fill", source: "past-found", paint: { "fill-color": color, "fill-opacity": ["case", ["<", ["get", "ef"], 0], 0.35, 0.72] } },
      { id: "past-found-edge", type: "line", source: "past-found", paint: lined || blocks ? { "line-color": paper, "line-width": 1.2 } : { "line-color": ["step", ["zoom"], color, 12.5, paper] as ExpressionSpecification, "line-width": ["step", ["zoom"], 5, 12.5, 1.2] as ExpressionSpecification } },
      // On an outline its rating stands along the line, as on a map of heights; on a block in its middle; a stretch has it beside the path.
      ...([true, false] as const).map((spot) => ({
        id: spot ? "past-found-name" : "past-found-line-name",
        type: "symbol" as const,
        source: "past-found",
        filter: ["all", [">=", ["get", "ef"], 0], ["==", ["get", "spot"], spot], ...(spot ? (blocks ? [] : [false]) : [[">=", ["zoom"], closer]])] as unknown as FilterSpecification,
        layout: { ...(!spot && { "symbol-placement": "line" as const, "symbol-spacing": 260 }), "text-field": ["concat", "EF", ["to-string", ["get", "ef"]]] as ExpressionSpecification, "text-font": font, "text-size": 13 },
        paint: words,
      })),
    ],
    SLOTS.warnings,
  );

  const path = useMemo(() => (x.path ? collection([{ type: "Feature", properties: { year: String(year) }, geometry: { type: "LineString", coordinates: x.path.map(at) } }]) : none), [x, year]);
  useGeoJsonLayers(
    "past-path",
    path,
    () => [
      { id: "past-path", type: "line", source: "past-path", layout: { "line-cap": "round" }, paint: { "line-color": ink, "line-width": 2, "line-dasharray": [2, 2] } },
    ],
    SLOTS.warnings,
  );

  // The year above the path and the ratings below it, never on the line. The strongest gets its place first, and one without room is left out.
  const names = useMemo(() => {
    if (!x.path) return none;
    const years = yearPlaces(x).map(({ share, from }) => {
      const b = beside(x, share, true);
      return point(b.at, { name: String(year), anchor: b.anchor, order: 10 + from, from, to: 99 });
    });
    const ratings = blocks ? [] : ratingPlaces(x).map(({ share, rating }) => {
      const b = beside(x, share, false);
      return point(b.at, { name: `EF${rating}`, anchor: b.anchor, order: -rating, from: 0, to: x.outlines.length ? closer : 99 });
    });
    return collection([...ratings, ...years]);
  }, [x, year, blocks, closer]);
  useGeoJsonLayers(
    "past-names",
    names,
    (font) => [
      { id: "past-names", type: "symbol", source: "past-names", filter: ["all", ["<=", ["get", "from"], ["zoom"]], [">", ["get", "to"], ["zoom"]]] as unknown as FilterSpecification, layout: { "text-field": ["get", "name"], "text-font": font, "text-size": 14, "text-anchor": ANCHOR, "text-offset": OFF, "text-padding": 8, "symbol-sort-key": ["get", "order"] as unknown as number }, paint: words },
    ],
    SLOTS.warnings,
  );

  // Before all the other names.
  const across = moment ? (moment.at.lon - Math.min(...x.path!.map((p) => p.lon))) / Math.max(1e-6, Math.max(...x.path!.map((p) => p.lon)) - Math.min(...x.path!.map((p) => p.lon))) : 0;
  const anchor = moment ? timeAnchor(x, moment.share, across) : "bottom";
  const here = useMemo(() => (moment ? collection([{ type: "Feature", properties: { time, anchor }, geometry: { type: "Point", coordinates: at(moment.at) } }]) : none), [moment, time, anchor]);
  useGeoJsonLayers(
    "past-here",
    here,
    (font) => [
      { id: "past-here", type: "circle", source: "past-here", paint: { "circle-radius": 8, "circle-color": paper, "circle-stroke-color": ink, "circle-stroke-width": 3 } },
      // Nothing to see: it keeps the names off the marker.
      { id: "past-here-room", type: "symbol", source: "past-here", layout: { "text-field": "O", "text-font": font, "text-size": 17, "text-allow-overlap": true }, paint: { "text-opacity": 0 } },
      { id: "past-here-time", type: "symbol", source: "past-here", layout: { "text-field": ["get", "time"], "text-font": font, "text-size": 15, "text-anchor": ANCHOR, "text-offset": ["match", ["get", "anchor"], "left", ["literal", [1, 0]], "right", ["literal", [-1, 0]], "bottom", ["literal", [0, -0.9]], "top-left", ["literal", [0.6, 0.6]], "top-right", ["literal", [-0.6, 0.6]], "bottom-left", ["literal", [0.6, -0.6]], ["literal", [-0.6, -0.6]]] as unknown as [number, number], "text-allow-overlap": true }, paint: words },
    ],
    SLOTS.tracks,
  );
  return null;
}

/** The map of one past tornado. Nothing on it moves by itself; every change of the view is there at once. */
export default function PastTornadoMap({ x, moment, time, blocks, onBlocks }: { x: PastTornado; moment: Moment | null; time: string; blocks: boolean; onBlocks: (on: boolean) => void }) {
  const t = useT();
  const [map, setMap] = useState<MlMap | null>(null);
  const line = x.path ?? [x.start, x.end];
  const [south, north] = [Math.min(...line.map((p) => p.lat)), Math.max(...line.map((p) => p.lat))];
  const [west, east] = [Math.min(...line.map((p) => p.lon)), Math.max(...line.map((p) => p.lon))];
  const whole = useCallback((m: MlMap) => m.fitBounds([[west, south], [east, north]], { padding: 48, maxZoom: 14, animate: false }), [west, south, east, north]);
  const ready = useCallback(
    (m: MlMap) => {
      // Closer, a block would seem to be about its few houses.
      m.setMaxZoom(15);
      setMap(m);
      whole(m);
    },
    [whole],
  );
  const date = dateFormat(t.locale, { timeZone: zoneOf(x), dateStyle: "long" }).format(x.d[0] * 60_000);
  const small = "sm" as const;
  return (
    <figure className="@container m-0">
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-canvas">
        {/* Above the map, not on it: there it would lie on a town's name. In one frame with it, so no picture of the map goes without. */}
        <p className="on-frame px-3 py-1.5 font-[650]" style={{ fontSize: "min(0.875rem, 18px)", lineHeight: 1.25 }}>
          {t("Past: {date}", { date })}
        </p>
        <div className="relative h-[min(60vh,30rem)] min-h-52">
        <MapView center={{ lat: (south + north) / 2, lon: (west + east) / 2 }} zoom={11} follow={false} onReady={ready} className="h-full">
          <Layers x={x} moment={moment} time={time} blocks={blocks} />
        </MapView>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 print:hidden">
        <Button size={small} disabled={!map} onClick={() => map && whole(map)}>{t("Whole path")}</Button>
        {moment && <Button size={small} disabled={!map} onClick={() => map?.jumpTo({ center: at(moment.at), zoom: Math.max(13.5, map.getZoom()) })}>{t("Show this place")}</Button>}
        <Button size={small} disabled={!map} onClick={() => map?.zoomIn({ animate: false })}>{t("Zoom in")}</Button>
        <Button size={small} disabled={!map} onClick={() => map?.zoomOut({ animate: false })}>{t("Zoom out")}</Button>
        {!!x.b?.length && <Button size={small} aria-pressed={blocks} className={blocks ? "border-accent" : undefined} onClick={() => onBlocks(!blocks)}>{t("Ratings by block")}</Button>}
      </div>
    </figure>
  );
}
