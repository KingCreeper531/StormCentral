"use client";

import type { OpeningModel } from "@/hooks/use-opening";
import { bearingDeg, compassWord, geometryContains, haversineKm, interpolate, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { startsAt } from "@/lib/alert-when";
import type { WeatherAlert } from "@/lib/api/types";
import { isOver } from "@/lib/alerting/told";
import { alertRow, isTest, placeInSentence } from "@/lib/opening";
import { byDanger, dangerRank, slabLevel } from "@/lib/warning-advice";
import { atSide } from "@/lib/weather/say-time";
import { formatters } from "@/lib/weather/units";
import type { AlertRow } from "./alert-rows";

/** Ten miles. */
const NEAR_KM = 16;
const STEPS = 20;

/** The nearest point of a warning's outline. */
function nearest(g: PolygonalGeometry, p: LatLon): LatLon {
  const rings = (g.type === "Polygon" ? g.coordinates : g.coordinates.flat()) as [number, number][][];
  let best = { at: p, km: Infinity };
  for (const ring of rings) {
    ring.slice(1).forEach(([lon, lat], i) => {
      const a = { lat: ring[i]![1], lon: ring[i]![0] };
      for (let n = 0; n <= STEPS; n++) {
        const at = interpolate(a, { lat, lon }, n / STEPS);
        const km = haversineKm(p, at);
        if (km < best.km) best = { at, km };
      }
    });
  }
  return best.at;
}

/** The one warning to act on now whose edge is this near, the worst first. Not beside one here that's as bad, nor one that is named already. */
export function warningBeside({ opening: o, around, place, say }: Pick<OpeningModel, "opening" | "around" | "place" | "say">): { alert: WeatherAlert; km: number; edge: LatLon } | null {
  if (o.example || o.kind === "unknown" || o.kind === "checking") return null;
  const here = Math.max(-1, ...o.alerts.filter((a) => slabLevel(a)).map(dangerRank));
  const named = new Set([...o.alerts, ...(o.storm?.alert ? [o.storm.alert] : [])].map((a) => a.id));
  for (const alert of [...around].sort(byDanger)) {
    if (!alert.geometry || (alert.source ?? "nws") !== "nws" || !slabLevel(alert) || dangerRank(alert) <= here || named.has(alert.id) || isOver(alert, say.now) || isTest(alert) || startsAt(alert, say.now) != null || geometryContains(alert.geometry, place)) continue;
    const edge = nearest(alert.geometry, place);
    const km = haversineKm(place, edge);
    if (km <= NEAR_KM) return { alert, km, edge };
  }
  return null;
}

/**
 * "Flash Flood Warning until 2:45 AM. 3 mi west of Willimantic, which isn't in it." A line in the frame's color, read out
 * when somebody comes to it and not before: it asks nobody to do anything. A press opens the warning's text. `Row`: the
 * page has it already, and brought along by this file it would be cut into one of its own.
 */
export function NearWarning({ model: m, Row }: { model: OpeningModel; Row: typeof AlertRow }) {
  const near = warningBeside(m);
  if (!near) return null;
  const { t, units } = m.say;
  const row = alertRow(near.alert, m.say);
  const place = placeInSentence(m.place.name) ?? t("your place");
  const vars = { place, distance: formatters(units).distanceKm(near.km), side: atSide(t(compassWord(bearingDeg(m.place, near.edge))), t) };
  return (
    <Row row={{ ...row, level: null }} meaning={near.km < 0.8 ? t("Right beside {place}, which isn't in it", vars) : t("{distance} {side} of {place}, which isn't in it", vars)} />
  );
}
