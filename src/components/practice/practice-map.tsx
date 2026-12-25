"use client";

import type { CanvasSource } from "maplibre-gl";
import { useEffect, useMemo } from "react";
import type { FeatureCollection } from "geojson";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { corners, moved } from "@/lib/practice/move";
import { ANCHOR, OUTLINE, PIXELS, RADIUS_KM } from "@/lib/practice/storm";
import { useGeoJsonLayers } from "../map/layers/use-geojson-source";
import { UserMarker } from "../map/layers/user-marker";
import { mapAlive, MapView, SLOTS, useMapContext } from "../map/map-view";

/** About 27 miles across on a phone: the town, and the storm on its way. */
const ZOOM = 8.8;

/** The radar picture of the moment, with the storm's point on the place. */
function Radar({ place, picture }: { place: LatLon; picture: HTMLImageElement }) {
  const { map } = useMapContext();
  const canvas = useMemo(() => Object.assign(document.createElement("canvas"), { width: PIXELS, height: PIXELS }), []);
  useEffect(() => {
    if (!map) return;
    map.addSource("practice-radar", { type: "canvas", canvas, coordinates: corners(place, RADIUS_KM), animate: false });
    map.addLayer({ id: "practice-radar", type: "raster", source: "practice-radar", paint: { "raster-opacity": 0.8, "raster-fade-duration": 0, "raster-resampling": "nearest" } }, SLOTS.radar);
    return () => {
      if (!mapAlive(map)) return;
      map.removeLayer("practice-radar");
      map.removeSource("practice-radar");
    };
  }, [map, canvas, place]);
  useEffect(() => {
    const at = canvas.getContext("2d");
    at?.clearRect(0, 0, PIXELS, PIXELS);
    at?.drawImage(picture, 0, 0);
    // A canvas that doesn't move is only looked at again when told to.
    const source = map?.getSource<CanvasSource>("practice-radar");
    source?.play();
    source?.pause();
  }, [map, canvas, picture, place]);
  return null;
}

/** The outline of the warning as it was issued, moved with the storm: broken purple and white, not a warning's red line. */
function Outline({ place }: { place: LatLon }) {
  const data = useMemo<FeatureCollection>(() => {
    const ring = moved(OUTLINE, ANCHOR, place).map((p) => [p.lon, p.lat]);
    return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]!]] } }] };
  }, [place]);
  useGeoJsonLayers(
    "practice-outline",
    data,
    () => [
      { id: "practice-outline-under", type: "line", source: "practice-outline", paint: { "line-color": "#ffffff", "line-width": 6 } },
      { id: "practice-outline-line", type: "line", source: "practice-outline", paint: { "line-color": "#6d28d9", "line-width": 4, "line-dasharray": [2, 1.5] } },
    ],
    SLOTS.warnings,
  );
  return null;
}

/** The person's own map with the storm moved onto it, and the word across it. */
export function PracticeMap({ place, name, picture }: { place: LatLon; name: string; picture: HTMLImageElement }) {
  const t = useT();
  return (
    <div className="@container relative h-full w-full overflow-hidden">
      <MapView center={place} zoom={ZOOM} interactive={false} follow={false}>
        <Radar place={place} picture={picture} />
        <Outline place={place} />
        <UserMarker lat={place.lat} lon={place.lon} name={name} />
      </MapView>
      <div aria-hidden className="pointer-events-none absolute inset-0 flex flex-col items-center justify-around overflow-hidden">
        {[0, 1].map((i) => (
          <span key={i} className="-rotate-12 font-[800] tracking-[0.08em] text-white opacity-70 [text-shadow:0_0_4px_#6d28d9,0_0_4px_#6d28d9,0_0_8px_#6d28d9]" style={{ fontSize: "min(3rem, 13cqw)", lineHeight: 1 }}>
            {t("PRACTICE")}
          </span>
        ))}
      </div>
    </div>
  );
}
