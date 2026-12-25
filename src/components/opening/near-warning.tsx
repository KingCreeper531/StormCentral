"use client";

import type { OpeningModel } from "@/hooks/use-opening";
import { bearingDeg, compassWord, geometryContains, haversineKm, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { startsAt } from "@/lib/alert-when";
import { hasEnded } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { alertRow, isTest, placeInSentence } from "@/lib/opening";
import { byDanger, dangerRank, slabLevel, warningKind } from "@/lib/warning-advice";
import { atSide } from "@/lib/weather/say-time";
import { formatters } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import type { AlertRow } from "./alert-rows";

/** Ten miles. */
const NEAR_KM = 16;

/** The nearest point of a warning's outline: on a flat map centred on `p`, as geo.ts measures distances to it. */
function nearest(g: PolygonalGeometry, p: LatLon): LatLon {
  const k = Math.cos((p.lat * Math.PI) / 180);
  let best = { at: p, d: Infinity };
  for (const ring of (g.type === "Polygon" ? g.coordinates : g.coordinates.flat()) as [number, number][][]) {
    ring.forEach(([lon, lat], i) => {
      const [nextLon, nextLat] = ring[i + 1] ?? ring[0]!;
      const [x, y, dx, dy] = [(lon - p.lon) * k, lat - p.lat, (nextLon - lon) * k, nextLat - lat];
      const f = Math.min(1, Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x + f * dx, y + f * dy);
      if (d < best.d) best = { at: { lat: lat + f * (nextLat - lat), lon: lon + f * (nextLon - lon) }, d };
    });
  }
  return best.at;
}

/**
 * The one warning to act on now whose edge is this near, the worst first. Not one that is named already, nor while the
 * page only has older lists. With one here, only a worse one of another kind: two tornado warnings, one "north of you",
 * would read as if the place's own weren't for it.
 */
export function warningBeside({ opening: o, around, place, say }: Pick<OpeningModel, "opening" | "around" | "place" | "say">): { alert: WeatherAlert; km: number; edge: LatLon } | null {
  if (o.example || o.stale || o.kind === "unknown" || o.kind === "checking" || o.notice?.about === "beside" || o.official?.is === "beside") return null;
  const own = o.alerts.filter((a) => slabLevel(a));
  const here = Math.max(-1, ...own.map(dangerRank));
  const kinds = new Set(own.map(warningKind));
  const named = new Set([...o.alerts, ...(o.storm?.alert ? [o.storm.alert] : [])].map((a) => a.id));
  for (const alert of [...around].sort(byDanger)) {
    if (!alert.geometry || (alert.source ?? "nws") !== "nws" || !slabLevel(alert) || dangerRank(alert) <= here || kinds.has(warningKind(alert)) || named.has(alert.id) || hasEnded(alert, say.now) || isTest(alert) || startsAt(alert, say.now) != null || geometryContains(alert.geometry, place)) continue;
    const edge = nearest(alert.geometry, place);
    const km = haversineKm(place, edge);
    if (km <= NEAR_KM) return { alert, km, edge };
  }
  return null;
}

/**
 * "Flash Flood Warning until 2:45 AM. Its edge is 3 mi west of the point we check for Willimantic." Never that the place
 * isn't in it: a searched town is one point here, and part of the town may well be. A line in the frame's color, read out
 * when somebody comes to it and not before: it asks nobody to take cover. A press opens the warning's text. `Row`: the
 * page has it already, and brought along by this file it would be cut into one of its own.
 */
export function NearWarning({ model: m, Row }: { model: OpeningModel; Row: typeof AlertRow }) {
  const me = useAppStore((s) => s.location.source === "gps");
  const near = warningBeside(m);
  return near && <Row row={{ ...alertRow(near.alert, m.say), level: null }} meaning={edgeLine(near, m, me)} />;
}

/** `me`: the place is the phone's own position. */
export function edgeLine(near: { km: number; edge: LatLon }, m: Pick<OpeningModel, "place" | "say">, me: boolean): string {
  const { t, units } = m.say;
  const place = placeInSentence(m.place.name) ?? t("your place");
  const vars = { place, distance: formatters(units).distanceKm(near.km), side: atSide(t(compassWord(bearingDeg(m.place, near.edge))), t) };
  return me ? t("Its edge is {distance} {side} of you", vars) : t("Its edge is {distance} {side} of the point we check for {place}. If you're out that way, check the map", vars);
}
