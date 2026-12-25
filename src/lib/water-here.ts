/**
 * What the gauges say of the water at a place: how warm it is, and how the river's flow is changing. One rule for the
 * Angler page (hooks/use-water-here) and for a custom alert for the bite index (components/alerts/alert-checks), so that
 * both have the same score.
 */
import type { RiverSite } from "./api/types";
import { haversineKm, type LatLon } from "./geo";
import { pickedGauge, type GaugePick } from "./river-gauges";
import { waterTempGauge } from "./river-water";
import { OLDEST_MS, waterGauge, type WaterKind, type WaterTempsResponse } from "./science/water-gauges";

export interface WaterHere {
  name: string;
  /** Null for the gauge the person picked: the list beside it has that. */
  km: number | null;
  kind: WaterKind | null;
  tempC: number;
  at: number;
}

/** USGS and the weather service number the same gauge differently: this close together it's one gauge. */
const SAME_GAUGE_KM = 1;

/**
 * The temperature is from the gauge the person picked, when it measures that, else from the nearest that is known to
 * work (feeds/water-temps). Where there is none, from USGS's own list, but never from a gauge that the first list leaves
 * out: without that list (`temps`) nothing says which those are, and it's estimated from the air. No value over 6 hours old.
 */
export function waterHere({ place, temps, sites, picks, now }: { place: LatLon & { name: string }; temps: WaterTempsResponse | undefined; sites: readonly RiverSite[]; picks: readonly GaugePick[]; now: number }): {
  water: WaterHere | null;
  /** The river gauge the page shows: the one picked, else the nearest. */
  site: RiverSite | null;
  flowChange24h: number | null;
} {
  const chosen = pickedGauge(picks, place);
  const site = sites.find((s) => s.id === chosen) ?? sites[0] ?? null;
  const works = (s: RiverSite) => !!s.waterTemp && now - Date.parse(s.waterTemp.latestTime) <= OLDEST_MS && !temps?.leftOut?.some(([lat, lon]) => haversineKm({ lat, lon }, s) <= SAME_GAUGE_KM);
  const of = (g: ReturnType<typeof waterTempGauge>, km: number | null): WaterHere | null => g && { name: g.name, km, kind: "river", tempC: g.waterTemp.latest, at: Date.parse(g.waterTemp.latestTime) };
  const nearest = temps ? waterTempGauge(sites.filter(works), null) : null;
  return {
    water: of(waterTempGauge([], site && site.id === chosen && works(site) ? site : null), null) ?? waterGauge(temps?.gauges, place.name, now) ?? of(nearest, nearest?.distanceKm ?? null),
    site,
    flowChange24h: site?.discharge?.change24h ?? null,
  };
}
