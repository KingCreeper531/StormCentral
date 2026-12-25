"use client";

import type { Map as MlMap } from "maplibre-gl";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import type { AirFormat, AirLayout } from "@/lib/broadcast/layout";
import type { BoxPlace } from "@/lib/broadcast/look";
import { boxSide, leadView, type BoxAt, type Rect } from "@/lib/broadcast/map-layout";
import type { LatLon, PolygonalGeometry } from "@/lib/geo";
import { useAirStore } from "@/store/air-store";
import { outlineOn } from "./outline-on";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const boxOf = (l: AirLayout): Rect | null => {
  const boxes = l.parts.filter((p) => p.part === "warning" || p.part === "sign").map((p) => p.box);
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

/** Bottom or top: where the warning's box hides less of its storm, looked at whenever the map comes to rest. On a picture that's `held` it stays: the map that moves by then is the next picture's. */
export function useBoxSide({ map, area, format, boxAt, held, arrange }: { map: MlMap | null; area: PolygonalGeometry | null; format: AirFormat; boxAt: BoxPlace; held: boolean; arrange: (side: BoxAt) => AirLayout }): BoxAt {
  const [side, setSide] = useState<BoxAt>("bottom");
  const auto = boxAt === "auto" && !format.tall;
  const look = useEffectEvent(() => {
    if (!map || !area || !auto) return;
    const bottom = boxOf(arrange("bottom"));
    const top = boxOf(arrange("top"));
    if (bottom && top) setSide(boxSide({ outline: outlineOn(map, area, format.k), bottom, top, before: side }));
  });
  useEffect(() => {
    if (!map || !area || !auto || held) return;
    const first = requestAnimationFrame(() => {
      if (!map.isMoving()) look();
    });
    const rest = () => look();
    map.on("moveend", rest);
    return () => {
      cancelAnimationFrame(first);
      map.off("moveend", rest);
    };
  }, [map, area, auto, format, held]);
  return boxAt === "auto" ? (auto && area ? side : "bottom") : boxAt;
}

/**
 * The map takes its box's size before it sets out. It watches the box itself, but hears of a new size after we do, and a
 * flight that has begun by then ends beside its aim, by half of what the box grew or shrank: the top of a warned area
 * was cut off, for the viewers as well.
 */
function fitted(map: MlMap) {
  const [box, canvas] = [map.getContainer(), map.getCanvas()];
  if (box.clientWidth !== canvas.clientWidth || box.clientHeight !== canvas.clientHeight) map.resize();
}

/**
 * Keeps a map that's smaller than what viewers see showing as much, when either changes its size (`out`: how much further
 * out it is). The view of a warning (`leads`) is worked out from the map's own size and stays as it is; and a flight
 * that's under way gets to its end first.
 */
export function useFurtherOut({ map, out, leads }: { map: MlMap | null; out: number; leads: boolean }) {
  const was = useRef(out);
  const step = useEffectEvent((by: number) => {
    if (map && !leads) map.jumpTo({ zoom: map.getZoom() + by });
  });
  useEffect(() => {
    if (!map) {
      was.current = out;
      return;
    }
    const go = () => {
      const by = out - was.current;
      was.current = out;
      if (Math.abs(by) > 0.002) step(by);
    };
    if (!map.isMoving()) return go();
    map.once("moveend", go);
    return () => void map.off("moveend", go);
  }, [map, out]);
}

/** An update of the same warning moves the map only when it no longer fits, or fits much larger. */
const ZOOM_STEP = 0.4;

/**
 * Brings the map to the warning that leads, into the part of the picture the
 * words leave free, and back to the place when none does. Moving the map by
 * hand ends that until the next pick (store/air-store).
 */
export function useAirCamera({
  map,
  lead,
  place,
  openingZoom,
  size,
  format,
  side,
  arrange,
  active,
}: {
  map: MlMap | null;
  lead: WeatherAlert | null;
  place: LatLon;
  openingZoom: number;
  size: { width: number; height: number };
  format: AirFormat;
  side: BoxAt;
  arrange: (side: BoxAt) => AirLayout;
  active: boolean;
}) {
  useEffect(() => {
    if (!map) return;
    const byHand = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) useAirStore.getState().setFollow(false);
    };
    map.on("movestart", byHand);
    return () => {
      map.off("movestart", byHand);
    };
  }, [map]);

  /** What the map was last brought to: a warning's own number stays the same through its updates. */
  const shown = useRef<{ id: string | null; references: readonly string[]; size: string } | null>(null);
  const bring = useEffectEvent(() => {
    if (!map) return;
    const last = shown.current;
    const window = `${size.width}x${size.height} ${place.lat},${place.lon}`;
    const go = (center: LatLon, zoom: number) => {
      fitted(map);
      map.easeTo({ center: [center.lon, center.lat], zoom, duration: reducedMotion() ? 0 : 1400, essential: true });
    };
    if (!lead?.geometry) {
      // The place's own view, but only back from a warning: otherwise the map is there already.
      if (last?.id) go(place, openingZoom);
      shown.current = { id: null, references: [], size: window };
      return;
    }
    const { free } = arrange(side);
    const { k } = format;
    const view = leadView({ area: lead.geometry, free: { x: free.x * k, y: free.y * k, w: free.w * k, h: free.h * k }, ...size });
    if (!view) return;
    const same = last?.id != null && last.size === window && (last.id === lead.id || !!lead.references?.includes(last.id));
    shown.current = { id: lead.id, references: lead.references ?? [], size: window };
    if (same) {
      const inside = outlineOn(map, lead.geometry, k).every(([x, y]) => x >= free.x - 4 && x <= free.x + free.w + 4 && y >= free.y - 4 && y <= free.y + free.h + 4);
      if (inside && Math.abs(view.zoom - map.getZoom()) < ZOOM_STEP) return;
    }
    go(view.center, view.zoom);
  });
  useEffect(() => {
    if (active) bring();
  }, [active, map, lead, side, size.width, size.height, place.lat, place.lon]);
}
