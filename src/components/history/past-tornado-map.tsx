"use client";

import type { FeatureCollection } from "geojson";
import type { ExpressionSpecification, FilterSpecification, Map as MlMap } from "maplibre-gl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { dateFormat } from "@/lib/intl";
import { useT } from "@/lib/i18n/use-t";
import type { LatLon } from "@/lib/geo";
import type { HouseColors } from "@/lib/map/buildings-3d";
import { MAX_PITCH, type MapStyle } from "@/lib/map/style";
import type { PastTornado } from "@/lib/past-tornadoes/format";
import { leastHouses, shapes } from "@/lib/past-tornadoes/houses";
import { EF_DARK, EF_LIGHT, UNRATED } from "@/lib/past-tornadoes/colors";
import { beside, ratingPlaces, ribbon, ribbonSteps, sideView, timeAnchor, wholeZoom, yearOf, yearPlaces, zoneOf, type Moment } from "@/lib/past-tornadoes/view";
import { useMapDark } from "@/hooks/use-map-dark";
import { OwnHouseColors } from "../map/layers/buildings-3d-layer";
import { useGeoJsonLayers } from "../map/layers/use-geojson-source";
import { MapView, SLOTS, useMapContext } from "../map/map-view";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { RatedHouses } from "./past-houses";

const at = (p: LatLon): [number, number] => [p.lon, p.lat];
const none: FeatureCollection = { type: "FeatureCollection", features: [] };
const collection = (features: FeatureCollection["features"]): FeatureCollection => ({ type: "FeatureCollection", features });
const area = (ring: readonly LatLon[], properties: Record<string, unknown>): FeatureCollection["features"][number] => ({ type: "Feature", properties, geometry: { type: "Polygon", coordinates: [ring.map(at)] } });

/** A label's distance from its point, in its own letters. */
const OFF = ["match", ["get", "anchor"], "left", ["literal", [1, 0]], "right", ["literal", [-1, 0]], "top", ["literal", [0, 0.6]], "bottom", ["literal", [0, -0.6]], "top-left", ["literal", [0.4, 0.4]], "top-right", ["literal", [-0.4, 0.4]], "bottom-left", ["literal", [0.4, -0.4]], ["literal", [-0.4, -0.4]]] as unknown as [number, number];
const ANCHOR = ["get", "anchor"] as unknown as "left";
const point = (p: LatLon, properties: Record<string, unknown>): FeatureCollection["features"][number] => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: at(p) } });

/** The colors of the ratings, by a property that holds one. */
const efColor = (dark: boolean, of: string) => ["match", ["get", of], ...(dark ? EF_DARK : EF_LIGHT).flatMap((c, i) => [i, c]), UNRATED] as unknown as ExpressionSpecification;
/** Only from the zoom `from` to `to`. */
const BETWEEN = [["<=", ["get", "from"], ["zoom"]], [">", ["get", "to"], ["zoom"]]];
/** On the ground: under the houses where they stand up, or they'd be painted over. */
const slotOf = (three: boolean) => (three ? SLOTS.flood : SLOTS.warnings);

/** What the survey found, on the ground. */
function Found({ x, blocks, three, closer }: { x: PastTornado; blocks: boolean; three: boolean; closer: number }) {
  const { dark } = useMapContext();
  const ink = dark ? "#ffffff" : "#16181b";
  const paper = dark ? "#0e0f11" : "#ffffff";
  const words = { "text-color": ink, "text-halo-color": paper, "text-halo-width": 1.8 };
  const color = efColor(dark, "ef");
  const lined = x.outlines.length > 0;
  const found = useMemo(() => {
    const ribbons = !blocks && !lined;
    const steps = !ribbons ? [{ from: 0, to: 99, pieces: shapes(x, blocks) }] : ribbonSteps(x).map(({ from, to, join }) => ({ from, to, pieces: ribbon(x, join) }));
    return collection(steps.flatMap(({ from, to, pieces }) => pieces.map((p) => area(p.ring, { ef: p.rating, spot: blocks || !lined, from, to }))));
  }, [x, blocks, lined]);
  const rated = [">=", ["get", "ef"], 0];
  useGeoJsonLayers(
    "past-found",
    found,
    () => [
      // Where nothing is known the path's own line is enough: gray between the colors made stripes of it.
      { id: "past-found", type: "fill", source: "past-found", filter: ["all", rated, ...BETWEEN] as unknown as FilterSpecification, paint: { "fill-color": color, "fill-opacity": three ? 0.3 : 0.72 } },
      { id: "past-found-edge", type: "line", source: "past-found", filter: ["all", rated, ...BETWEEN] as unknown as FilterSpecification, paint: lined || blocks || three ? { "line-color": three ? color : paper, "line-width": 1.2 } : { "line-color": ["step", ["zoom"], color, 12.5, paper] as ExpressionSpecification, "line-width": ["step", ["zoom"], 7, 12.5, 1.2] as ExpressionSpecification } },
      { id: "past-found-none", type: "line", source: "past-found", minzoom: 12.5, filter: ["all", ["<", ["get", "ef"], 0], ...BETWEEN] as unknown as FilterSpecification, paint: { "line-color": UNRATED, "line-width": 1.2 } },
    ],
    slotOf(three),
  );
  // In a source of their own: over the houses, whatever they stand on.
  useGeoJsonLayers(
    "past-found-names",
    found,
    (font) => [
      // On an outline its rating stands along the line, as on a map of heights; on a block in its middle; a stretch has it beside the path.
      ...([true, false] as const).map((spot) => ({
        id: spot ? "past-found-name" : "past-found-line-name",
        type: "symbol" as const,
        source: "past-found-names",
        filter: ["all", rated, ["==", ["get", "spot"], spot], ...(spot ? (blocks ? [] : [false]) : [[">=", ["zoom"], closer]])] as unknown as FilterSpecification,
        layout: { ...(!spot && { "symbol-placement": "line" as const, "symbol-spacing": 260 }), "text-field": ["concat", "EF", ["to-string", ["get", "ef"]]] as ExpressionSpecification, "text-font": font, "text-size": 13 },
        paint: words,
      })),
    ],
    SLOTS.warnings,
  );
  return null;
}

/** The way it went. */
function Path({ x, three }: { x: PastTornado; three: boolean }) {
  const { dark } = useMapContext();
  const path = useMemo(() => (x.path ? collection([{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: x.path.map(at) } }]) : none), [x]);
  useGeoJsonLayers("past-path", path, () => [{ id: "past-path", type: "line", source: "past-path", layout: { "line-cap": "round" }, paint: { "line-color": dark ? "#ffffff" : "#16181b", "line-width": 2, "line-dasharray": [2, 2] } }], slotOf(three));
  return null;
}

function Layers({ x, moment, time, blocks, three }: { x: PastTornado; moment: Moment | null; time: string; blocks: boolean; three: boolean }) {
  const { dark } = useMapContext();
  const t = useT();
  const year = yearOf(x);
  const ink = dark ? "#ffffff" : "#16181b";
  const paper = dark ? "#0e0f11" : "#ffffff";
  const words = { "text-color": ink, "text-halo-color": paper, "text-halo-width": 1.8 };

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

  // On the whole path the outlines are too narrow for names on their lines: there the strongest has one beside it.
  const closer = useMemo(() => (x.path ? wholeZoom(x) + 2 : 0), [x]);

  // The year above the path and the ratings below it, never on the line. The strongest gets its place first, and one without room is left out.
  const names = useMemo(() => {
    if (!x.path) return none;
    const years = yearPlaces(x).map(({ share, from }) => {
      const b = beside(x, share, true);
      return point(b.at, { name: year, anchor: b.anchor, order: 10 + from, from, to: 99 });
    });
    const steps = x.outlines.length ? [{ from: 0, to: closer, join: 1 }] : ribbonSteps(x);
    const ratings = blocks ? [] : steps.flatMap(({ from, to, join }) =>
      ratingPlaces(x, join).map(({ share, rating }) => {
        const b = beside(x, share, false);
        return point(b.at, { name: `EF${rating}`, anchor: b.anchor, order: -rating, from, to });
      }),
    );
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
  return (
    <>
      <Found key={`${blocks}${three}`} x={x} blocks={blocks} three={three} closer={closer} />
      <Path key={String(three)} x={x} three={three} />
    </>
  );
}

const flat = (s: MapStyle): MapStyle => ({ ...s, terrain3d: false, buildings3d: false });
/** The 3D buildings of Map style, whether somebody has them on there or not. */
const standing = (s: MapStyle): MapStyle => ({ ...s, terrain3d: false, buildings3d: true });
/** All houses stand at their full height from here on (lib/map/buildings-3d), and some streets around them are still in view. */
const HOUSES_ZOOM = 15;
const TILT = 55;
/** A long word in large letters goes on in a second line, or the page would be wider than the phone. */
const WRAPS = "h-auto min-h-8 max-w-full shrink py-1 whitespace-normal";

/**
 * The map of one past tornado. Nothing on it moves by itself; every change of the view is there at once. In 3D (`three`)
 * today's houses stand along the path in the color of the ground they're on, and the view goes along with the time.
 */
export default function PastTornadoMap({ x, moment, time, blocks, onBlocks, three, onThree, note, children }: { x: PastTornado; moment: Moment | null; time: string; blocks: boolean; onBlocks: (on: boolean) => void; three: boolean; /** Null: where its damage lay isn't known well enough to color a house by. */
  onThree: ((on: boolean) => void) | null; /** What the colors on the map in 3D mean here, in its frame. */ note: string | null; /** The slider, right under the map. */ children?: React.ReactNode }) {
  const t = useT();
  const dark = useMapDark();
  const colors = useMemo<HouseColors | null>(() => (three ? { has: ["has", "e"], color: efColor(dark, "e"), opacity: 0.95 } : null), [three, dark]);
  const shown = useMemo(() => shapes(x, blocks, 0), [x, blocks]);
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
  // The code that tilts comes with the switch, and would glide there: a map that's tilted already it leaves as it is.
  const spot = moment?.at ?? x.start;
  useEffect(() => {
    if (!map) return;
    if (three) map.setMaxPitch(MAX_PITCH).jumpTo({ center: at(spot), zoom: Math.max(HOUSES_ZOOM, map.getZoom()), pitch: TILT, bearing: map.getPitch() > 5 ? map.getBearing() : sideView(x) });
    // Only with the time: who looks around stays there until then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, three, spot.lat, spot.lon]);
  useEffect(() => {
    if (!map || three) return;
    map.jumpTo({ pitch: 0, bearing: 0 });
    whole(map);
  }, [map, three, whole]);
  const date = dateFormat(t.locale, { timeZone: zoneOf(x), dateStyle: "long" }).format(x.d[0] * 60_000);
  const small = "sm" as const;
  return (
    <figure className="@container m-0">
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-line bg-canvas">
        {/* Above the map, not on it: there it would lie on a town's name. In one frame with it, so no picture of the map goes without. */}
        <p className="on-frame px-3 py-1.5 font-[650]" style={{ fontSize: "min(0.875rem, 18px)", lineHeight: 1.25 }}>
          {three ? t("Past: {date}. Today's houses, not those of that day.", { date }) : t("Past: {date}", { date })}
        </p>
        <div className="relative h-[min(60vh,30rem)] min-h-52">
        <OwnHouseColors value={colors}>
          <MapView center={{ lat: (south + north) / 2, lon: (west + east) / 2 }} zoom={11} follow={false} allow3d={three} restyle={three ? standing : flat} onReady={ready} className="h-full">
            <Layers x={x} moment={moment} time={time} blocks={blocks} three={three} />
            {three && <RatedHouses shown={shown} least={leastHouses(x, blocks)} />}
          </MapView>
        </OwnHouseColors>
        </div>
        {note && <p className="on-frame px-3 py-1.5" style={{ fontSize: "min(0.875rem, 18px)", lineHeight: 1.3 }}>{note}</p>}
      </div>
      {children}
      <div className="mt-2 flex flex-wrap gap-2 print:hidden">
        {onThree && <Button size={small} disabled={!map} aria-pressed={three} className={cn(WRAPS, three && "border-accent")} onClick={() => onThree(!three)}>{t("Houses in 3D")}</Button>}
        <Button size={small} className={WRAPS} disabled={!map} onClick={() => (three ? onThree?.(false) : map && whole(map))}>{t("Whole path")}</Button>
        {moment && <Button size={small} className={WRAPS} disabled={!map} onClick={() => map?.jumpTo({ center: at(moment.at), zoom: Math.max(13.5, map.getZoom()) })}>{t("Show this place")}</Button>}
        <Button size={small} className={WRAPS} disabled={!map} onClick={() => map?.zoomIn({ animate: false })}>{t("Zoom in")}</Button>
        <Button size={small} className={WRAPS} disabled={!map} onClick={() => map?.zoomOut({ animate: false })}>{t("Zoom out")}</Button>
        {!!x.b?.length && <Button size={small} aria-pressed={blocks} className={cn(WRAPS, blocks && "border-accent")} onClick={() => onBlocks(!blocks)}>{t("Ratings by block")}</Button>}
      </div>
    </figure>
  );
}
