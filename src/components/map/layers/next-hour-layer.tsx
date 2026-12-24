"use client";

import type { CanvasSource } from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { BBox } from "@/lib/geo";
import { frameFor, paint, stillGood, type NextHourKind, type Painted } from "@/lib/next-hour/next-hour";
import { mapAlive, SLOTS, useMapContext } from "../map-view";

const SRC = "next-hour";

function fill(canvas: HTMLCanvasElement, { pixels, width, height }: Painted): HTMLCanvasElement {
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.putImageData(new ImageData(pixels, width, height), 0, 0);
  return canvas;
}

/**
 * The chance of rain or storms within the next hour, in three steps of one colour. It lies under the radar, which keeps
 * its colours: what's seen around a storm is where it may still come.
 */
export function NextHourLayer({ cells, kind, view, shown }: { cells: Uint8Array; kind: NextHourKind; view: BBox | null; /** Not over a picture of the past. */ shown: boolean }) {
  const { map } = useMapContext();
  const last = useRef<{ cells: Uint8Array; kind: NextHourKind; frame: Omit<Painted, "pixels">; canvas: HTMLCanvasElement } | null>(null);

  useEffect(
    () => () => {
      last.current = null;
      if (!mapAlive(map)) return;
      if (map.getLayer(SRC)) map.removeLayer(SRC);
      if (map.getSource(SRC)) map.removeSource(SRC);
    },
    [map],
  );

  useEffect(() => {
    if (!mapAlive(map) || !view) return;
    const draw = (view: BBox, moving: boolean) => {
      const frame = frameFor(view);
      if (!frame) return;
      const had = last.current;
      if (had && had.cells === cells && had.kind === kind && stillGood(had.frame, view, frame, moving)) return;
      const { box } = frame;
      const canvas = fill(had?.canvas ?? document.createElement("canvas"), paint(cells, kind, frame));
      last.current = { cells, kind, frame, canvas };
      const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [
        [box.west, box.north],
        [box.east, box.north],
        [box.east, box.south],
        [box.west, box.south],
      ];
      const src = map.getSource(SRC) as CanvasSource | undefined;
      if (src) {
        src.setCoordinates(coordinates);
        // A still canvas is read again only when told.
        src.play();
        src.pause();
      } else {
        map.addSource(SRC, { type: "canvas", canvas, coordinates, animate: false });
        map.addLayer({ id: SRC, type: "raster", source: SRC, paint: { "raster-resampling": "linear", "raster-fade-duration": 0 } }, SLOTS.radar);
      }
      map.triggerRepaint();
    };
    draw(view, false);
    // A move can go past the picture before it ends. What isn't painted yet would look like "no chance".
    const onMove = () => {
      const b = map.getBounds();
      draw({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() }, true);
    };
    map.on("move", onMove);
    return () => void map.off("move", onMove);
  }, [map, cells, kind, view]);

  // After the one above, which makes the layer.
  useEffect(() => {
    if (mapAlive(map) && map.getLayer(SRC)) map.setPaintProperty(SRC, "raster-opacity", shown ? 1 : 0);
  }, [map, cells, view, shown]);

  return null;
}
