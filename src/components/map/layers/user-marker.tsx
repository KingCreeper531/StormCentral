"use client";

import { Marker } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useT } from "@/lib/i18n/use-t";
import { nameRule, placeLabel, type StormMark } from "@/lib/map-marks";
import { mapLook } from "@/lib/map-mark-colors";
import { townFilters } from "@/lib/map/dress";
import { useAppStore } from "@/store/app-store";
import { mapAlive, useMapContext } from "../map-context";
import { isSmallMap, nameBlockers } from "./mark-dom";
import { placeMark } from "./place-mark";
import { useMarkColors } from "./use-mark-colors";

const NO_STORMS: readonly Pick<StormMark, "now">[] = [];

/**
 * "You are here": a light disc with an accent centre and a dark edge, so it holds up over bright radar, and the
 * place's name in bold beside it, there even when the basemap has no names. Map data never uses this shape (official
 * reports are squares, posts are signs on a disc), so it can't be mistaken for a report. A DOM marker, so it always
 * draws above the map's own layers; it ignores pointer events so a report underneath stays tappable.
 *
 * The basemap's own name for the same town is hidden while the marker is there. The name stands on the right, on the
 * left when a storm comes in from the east or the map ends there, and over or under the marker when the map ends on
 * one side and the storm comes in from the other (lib/map-marks: nameSpot).
 */
export function UserMarker({
  lat,
  lon,
  name,
  storms = NO_STORMS,
}: {
  lat: number;
  lon: number;
  /** Shown beside the marker. Left out: the selected location's, when this is it. Null: no name. */
  name?: string | null;
  /** The storms coming here (StormMarksLayer's marks): the name keeps out of their way, dark on a light halo like the picture's. */
  storms?: readonly Pick<StormMark, "now">[];
}) {
  const { map, baseLayers, dark, satellite } = useMapContext();
  const t = useT();
  const colors = useMarkColors();
  const own = useAppStore((s) => (s.location.lat === lat && s.location.lon === lon ? s.location.name : null));
  const full = name === undefined ? own : name;
  // "My location" is stored in English when there's no town for it.
  const label = placeLabel(full === "My location" ? t("My location") : full);
  const storm = storms.length > 0;
  const { side, flip, over } = useMemo(() => nameRule({ lat, lon }, storms), [lat, lon, storms]);
  const look = mapLook({ dark, satellite });

  useEffect(() => {
    // A change of theme gets here with the map that has just gone: anything added to it would keep it in memory.
    if (!mapAlive(map)) return;
    const { el, put } = placeMark({ small: isSmallMap(map), colors, label, look: storm ? "light" : look, says: t("Selected location") });
    const marker = new Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
    if (!label) {
      return () => {
        if (mapAlive(map)) marker.remove();
        else el.remove();
      };
    }

    const blockers = nameBlockers(map, "place-name-room");
    const place = () => {
      if (!mapAlive(map)) return;
      const { x0, x1, y0, y1 } = put(map.project([lon, lat]), map.getContainer(), { side, flip, over });
      // The disc and the name as one box.
      blockers.set([{ at: { lat, lon }, dx: (x0 + x1) / 2, dy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 }]);
    };
    place();
    map.on("moveend", place);
    map.on("resize", place);
    document.fonts?.addEventListener("loadingdone", place);
    return () => {
      document.fonts?.removeEventListener("loadingdone", place);
      if (!mapAlive(map)) {
        el.remove();
        return;
      }
      map.off("moveend", place);
      map.off("resize", place);
      blockers.remove();
      marker.remove();
    };
  }, [map, lat, lon, t, colors, label, storm, side, flip, over, look]);

  // The basemap's own name for the town goes while ours is there. A place that drifts a little (GPS) keeps the same
  // condition: changing it lays the basemap's names out again.
  const [nearLat, nearLon] = [Math.round(lat * 20) / 20, Math.round(lon * 20) / 20];
  useEffect(() => {
    if (!mapAlive(map) || !label) return;
    // When the map opens they're set already (lib/map/dress).
    const changed = townFilters(baseLayers, { name: full ?? "", lat: nearLat, lon: nearLon }).filter((t) => map.getLayer(t.id));
    for (const { id, filter } of changed) map.setFilter(id, filter as Parameters<typeof map.setFilter>[1]);
    return () => {
      if (!mapAlive(map)) return;
      for (const { id } of changed) if (map.getLayer(id)) map.setFilter(id, baseLayers.find((l) => l.id === id)?.filter as Parameters<typeof map.setFilter>[1]);
    };
  }, [map, baseLayers, label, full, nearLat, nearLon]);
  return null;
}
