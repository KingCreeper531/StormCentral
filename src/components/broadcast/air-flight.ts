import type { FlyToOptions, Map as MlMap } from "maplibre-gl";

/**
 * Every flight of the map on air: to a warning, back to the place, to a scene. MapLibre works out a flight in the pixels of
 * the map's size as it begins: one that changes its size under way ends beside its aim, by half of what it grew or
 * shrank, and stays there. The top of a warned area was cut off that way, for the viewers as well.
 */
type Aim = FlyToOptions & { zoom: number; duration: number };
interface Flight {
  aim: Aim;
  /** Begins it anew from where the map is, in the time that's left. */
  again: () => void;
  /** Nobody looks after it any more. */
  drop: () => void;
}
const flights = new WeakMap<MlMap, Flight>();
/** What's left of a flight that begins anew takes at least this long: no leap. */
const REST_MS = 300;

/** The map takes its box's size before it sets out. It watches the box itself, but hears of a new size after we do. */
function fitted(map: MlMap) {
  const [box, canvas] = [map.getContainer(), map.getCanvas()];
  if (box.clientWidth !== canvas.clientWidth || box.clientHeight !== canvas.clientHeight) map.resize();
}

/** Flies there, and gets there also when the map changes its size under way. The next flight, or a hand on the map, ends it. */
export function fly(map: MlMap, how: "easeTo" | "flyTo", aim: Aim) {
  flights.get(map)?.drop();
  fitted(map);
  map[how](aim);
  if (!map.isMoving()) return;
  const since = performance.now();
  const flight: Flight = {
    aim,
    again: () => fly(map, how, { ...flight.aim, duration: Math.max(REST_MS, aim.duration - (performance.now() - since)) }),
    drop: () => {
      map.off("resize", flight.again);
      map.off("moveend", flight.drop);
      if (flights.get(map) === flight) flights.delete(map);
    },
  };
  flights.set(map, flight);
  map.on("resize", flight.again);
  map.on("moveend", flight.drop);
}

/** One of these flights is under way. */
export const isFlying = (map: MlMap) => flights.has(map);

/** Changes how near the flight that's under way ends. False: there's none. */
export function flyNearer(map: MlMap, by: number): boolean {
  const flight = flights.get(map);
  if (!flight) return false;
  flight.aim = { ...flight.aim, zoom: flight.aim.zoom + by };
  flight.again();
  return true;
}
