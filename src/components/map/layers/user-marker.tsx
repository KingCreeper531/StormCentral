"use client";

import { Marker } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import { useT } from "@/lib/i18n/use-t";
import { nameSide, placeLabel, type StormMark } from "@/lib/map-marks";
import { mapLook, wordColors } from "@/lib/map-mark-colors";
import { withoutTown } from "@/lib/map-place-label";
import { layerGroup } from "@/lib/map/style";
import { useAppStore } from "@/store/app-store";
import { mapAlive, useMapContext } from "../map-view";
import { halo, isSmallMap, nameBlockers } from "./mark-dom";
import { useMarkColors } from "./use-mark-colors";

const NO_STORMS: readonly Pick<StormMark, "now">[] = [];
/** From the disc's middle to the name, and room kept at the map's edge. */
const NAME_GAP = 5;
const EDGE = 8;

/**
 * "You are here": a light disc with an accent centre and a dark edge, so it holds up over bright radar, and the
 * place's name in bold beside it, there even when the basemap has no names. Map data never uses this shape (official
 * reports are squares, posts are signs on a disc), so it can't be mistaken for a report. A DOM marker, so it always
 * draws above the map's own layers; it ignores pointer events so a report underneath stays tappable.
 *
 * The basemap's own name for the same town is hidden while the marker is there. The name stands on the right, on the
 * left when a storm comes in from the east or the map ends there.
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
  const side = useMemo(() => nameSide({ lat, lon }, storms), [lat, lon, storms]);
  const look = mapLook({ dark, satellite });

  useEffect(() => {
    if (!map) return;
    const small = isSmallMap(map);
    const size = small ? 18.5 : 20.5;
    const el = document.createElement("div");
    el.className = "pointer-events-none";
    // The live stream names the place itself.
    el.dataset.offAir = "";
    el.style.cssText = `width:${size}px;height:${size}px`;
    const disc = document.createElement("div");
    disc.className = "grid size-full place-items-center rounded-full";
    disc.style.cssText = `background:${colors.ink};border:2.5px solid ${colors.frame};box-sizing:border-box`;
    disc.setAttribute("role", "img");
    disc.setAttribute("aria-label", t("Selected location"));
    const dot = document.createElement("span");
    dot.className = "block rounded-full";
    dot.style.cssText = `width:${size * 0.42}px;height:${size * 0.42}px;background:${colors.dot}`;
    disc.append(dot);
    el.append(disc);
    const marker = new Marker({ element: el }).setLngLat([lon, lat]).addTo(map);
    if (!label) {
      return () => {
        if (mapAlive(map)) marker.remove();
        else el.remove();
      };
    }

    // Over a storm's colours dark on light reads best on every map; on a quiet map the words follow the map.
    const words = wordColors(storm ? "light" : look, colors);
    const text = document.createElement("span");
    text.textContent = label;
    text.dataset.mapName = "";
    text.style.cssText = `position:absolute;top:50%;transform:translateY(-50%);white-space:nowrap;font-family:var(--font-sans);font-weight:700;font-size:${small ? 15 : 16}px;line-height:20px;color:${words.text};text-shadow:${halo(words.halo, 2.2)}`;
    el.append(text);
    const blockers = nameBlockers(map, "place-name-room");
    let at: "left" | "right" | null = null;
    const place = () => {
      if (!mapAlive(map)) return;
      const w = text.offsetWidth;
      const room = map.getContainer().clientWidth - map.project([lon, lat]).x - size / 2 - NAME_GAP - EDGE;
      const next = side === "left" || room < w ? "left" : "right";
      if (next !== at) {
        at = next;
        text.style.left = next === "right" ? `${size + NAME_GAP}px` : "auto";
        text.style.right = next === "left" ? `${size + NAME_GAP}px` : "auto";
      }
      // The disc and the name as one box.
      const total = size + NAME_GAP + w;
      blockers.set([{ at: { lat, lon }, dx: ((next === "right" ? 1 : -1) * (total - size)) / 2, dy: 0, w: total, h: size }]);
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
  }, [map, lat, lon, t, colors, label, storm, side, look]);

  // The basemap's own name for the town goes while ours is there. A place that drifts a little (GPS) keeps the same
  // condition: changing it lays the basemap's names out again.
  const [nearLat, nearLon] = [Math.round(lat * 20) / 20, Math.round(lon * 20) / 20];
  useEffect(() => {
    if (!mapAlive(map) || !label) return;
    const town = (full ?? "").split(",")[0]!.trim();
    const changed: { id: string; filter: unknown }[] = [];
    for (const l of baseLayers) {
      if (layerGroup(l) !== "placeLabels" || !map.getLayer(l.id)) continue;
      const filter = withoutTown(l.filter, town, { lat: nearLat, lon: nearLon });
      if (!filter) continue;
      map.setFilter(l.id, filter as Parameters<typeof map.setFilter>[1]);
      changed.push({ id: l.id, filter: l.filter });
    }
    return () => {
      if (!mapAlive(map)) return;
      for (const { id, filter } of changed) if (map.getLayer(id)) map.setFilter(id, filter as Parameters<typeof map.setFilter>[1]);
    };
  }, [map, baseLayers, label, full, nearLat, nearLon]);
  return null;
}
