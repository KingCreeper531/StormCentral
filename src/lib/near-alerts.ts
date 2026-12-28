import { withoutCopies } from "./alerts";
import type { WeatherAlert } from "./api/types";
import { distanceToGeometryKm, geometryContains, type LatLon } from "./geo";
import { mayBeWithin } from "./geo-box";
import { byDanger } from "./warning-advice";

export interface NearAlert {
  alert: WeatherAlert;
  distanceKm: number;
  inside: boolean;
}

/** The alerts over a place or within `radiusKm` of it, what's over it first, then a tornado that is there, then the most serious. `here`: those the place's own answer names, also without a shape. */
export function nearAlerts(alerts: readonly WeatherAlert[], here: readonly WeatherAlert[], at: LatLon, radiusKm: number): NearAlert[] {
  const out = new Map<string, NearAlert>();
  const one = new Set(withoutCopies([...alerts, ...here]));
  for (const a of alerts) {
    if (!a.geometry || !one.has(a) || !mayBeWithin(a.geometry, at, radiusKm)) continue;
    const inside = geometryContains(a.geometry, at);
    const distanceKm = inside ? 0 : distanceToGeometryKm(a.geometry, at);
    if (distanceKm <= radiusKm) out.set(a.id, { alert: a, distanceKm, inside });
  }
  for (const a of here) if (one.has(a) && !out.has(a.id)) out.set(a.id, { alert: a, distanceKm: 0, inside: true });
  return [...out.values()].sort((x, y) => Number(y.inside) - Number(x.inside) || byDanger(x.alert, y.alert) || x.distanceKm - y.distanceKm);
}
