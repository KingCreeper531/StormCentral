import type { Map as MlMap } from "maplibre-gl";
import { useCallback, useSyncExternalStore } from "react";
import { START_PITCH, tilts } from "@/lib/map/style";
import { useMapStyleStore } from "@/store/map-style-store";
import { useStorm3d } from "@/store/storm-3d-store";

export interface MapTilt {
  /** Degrees from straight above, and degrees the map's top is turned from north; whole ones. */
  pitch: number;
  bearing: number;
  /** Seen from straight above, north up. */
  flat: boolean;
  /** Flat again and north up; from there, tilted. */
  toggle: () => void;
}

/** How the map is tilted and turned while 3D terrain or buildings are on, and the way there and back. Null while it's off: the map is flat then. */
export function useMapTilt(map: MlMap | null, /** In 3D without the settings saying so. */ also = false): MapTilt | null {
  const storm = useStorm3d((s) => s.map === map);
  const on = useMapStyleStore((s) => tilts(s.style)) || also || storm;
  const subscribe = useCallback(
    (changed: () => void) => {
      if (!map || !on) return () => {};
      map.on("pitch", changed);
      map.on("rotate", changed);
      return () => {
        map.off("pitch", changed);
        map.off("rotate", changed);
      };
    },
    [map, on],
  );
  const view = useSyncExternalStore(
    subscribe,
    () => (map && on ? `${Math.round(map.getPitch())} ${Math.round(map.getBearing())}` : "0 0"),
    () => "0 0",
  );
  const [pitch, bearing] = view.split(" ").map(Number) as [number, number];
  const flat = !pitch && !bearing;
  const toggle = useCallback(() => map?.easeTo(flat ? { pitch: START_PITCH, duration: 700 } : { pitch: 0, bearing: 0, duration: 700 }), [map, flat]);
  return map && on ? { pitch, bearing, flat, toggle } : null;
}
