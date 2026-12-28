import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { WeatherAlert } from "@/lib/api/types";
import type { BBox } from "@/lib/geo";
import { closeEnough, crosses, tornadoesIn, type NearTornado } from "@/lib/past-tornadoes/load";

type InView = Omit<NearTornado, "km">;
const NONE: readonly InView[] = [];

/** Warnings under which nothing of the past stays on the map. */
const NOW_WARNED = new Set(["Tornado Warning", "Severe Thunderstorm Warning"]);
/** A tornado or severe thunderstorm warning touches the view: then nothing of the past is on the map, so that nobody takes one for the other. */
export const warnedNow = (alerts: readonly WeatherAlert[], b: BBox): boolean =>
  alerts.some((a) => {
    if (!NOW_WARNED.has(a.event) || !a.geometry) return false;
    const rings = (a.geometry.type === "Polygon" ? [a.geometry.coordinates] : a.geometry.coordinates).map((p) => p[0]!.map(([lon, lat]) => ({ lon: lon!, lat: lat! })));
    const lats = rings.flat().map((p) => p.lat);
    const lons = rings.flat().map((p) => p.lon);
    return Math.min(...lats) <= b.north && Math.max(...lats) >= b.south && Math.min(...lons) <= b.east && Math.max(...lons) >= b.west;
  });

/** Farther out than this many degrees from south to north only those of EF2 and stronger are shown: around Oklahoma City there are 150. */
const ALL_VIEW = 0.35;

export type PastInView = { list: readonly InView[]; /** Only EF2 and stronger. */ strong: boolean; why: null | "far" | "warned" | "unsure" | "loading" | "failed" };

/** The warnings as the page knows them, whatever of them it draws. */
export interface Known {
  all: readonly WeatherAlert[];
  /** They couldn't be loaded, are old, or haven't come yet: then nobody knows that there is none. */
  warningsFailed: boolean;
  warningsLoading: boolean;
}

/** The past tornadoes in a view of the map (lib/past-tornadoes). The map and the list beside its switch ask for the same. */
export function usePastInView(bbox: BBox | null, { all, warningsFailed, warningsLoading }: Known): PastInView {
  const why = !bbox ? "loading" : warnedNow(all, bbox) ? "warned" : warningsFailed || warningsLoading ? "unsure" : closeEnough(bbox) ? null : "far";
  // A tenth of a degree at a time: a small move of the map asks for nothing new.
  const b = bbox && { west: Math.floor(bbox.west * 10) / 10, south: Math.floor(bbox.south * 10) / 10, east: Math.ceil(bbox.east * 10) / 10, north: Math.ceil(bbox.north * 10) / 10 };
  const q = useQuery({ queryKey: ["past-tornadoes", "view", b], queryFn: () => tornadoesIn(b!), enabled: !why, placeholderData: keepPreviousData, staleTime: Infinity, networkMode: "always", retry: 1 });
  const strong = !!bbox && bbox.north - bbox.south > ALL_VIEW;
  if (why) return { list: NONE, strong, why };
  if (q.isError) return { list: NONE, strong, why: "failed" };
  if (!q.data) return { list: NONE, strong, why: "loading" };
  const list = q.data.filter(({ tornado: x }) => (!strong || x.r >= 2) && crosses(x.path ?? [x.start, x.end], bbox!));
  // Until the new view's are here these are the last one's: the map may keep them, but nobody may read "none" from it.
  return { list, strong, why: q.isPlaceholderData ? "loading" : null };
}
