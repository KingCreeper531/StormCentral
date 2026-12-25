"use client";

import { useNationalAlerts } from "@/hooks/queries";
import type { OpeningModel } from "@/hooks/use-opening";
import { bearingDeg, compassWord, geometryContains, haversineKm, type LatLon, type PolygonalGeometry } from "@/lib/geo";
import { startsAt } from "@/lib/alert-when";
import { isOver as hasRun } from "@/lib/alerting/told";
import type { WeatherAlert } from "@/lib/api/types";
import { trueTime } from "@/lib/feeds/true-time";
import { BESIDE_KM, NEAR_KM } from "@/lib/none-out";
import { alertRow, isOldList, isOver, isTest, lastChecked, placeInSentence } from "@/lib/opening";
import { byDanger, dangerRank, slabLevel, warningKind } from "@/lib/warning-advice";
import { knownAt } from "@/lib/warnings-age";
import { atSide } from "@/lib/weather/say-time";
import { formatters } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import type { AlertRow } from "./alert-rows";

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

export interface Near {
  alert: WeatherAlert;
  km: number;
  edge: LatLon;
}

const TORNADO = /^(tornado|wind)$/;
/** An emergency or a "particularly dangerous situation". */
const worst = (a: WeatherAlert) => a.tags.some((x) => x === "PDS" || / EMERGENCY$/.test(x));

/**
 * The warnings to act on now whose edge is this near: of the worst kind the nearest, and an emergency farther off beside
 * it. Not one that is named already. With one here, or right beside the place and told as that, only a worse one of
 * another kind: two tornado warnings, one "north of you", would read as if the place's own weren't for it. A tornado
 * warning always, unless there's one here. `older`: the country's list, when it's too old for the rest of the page.
 */
export function warningsBeside({ opening: o, around, place, say }: Pick<OpeningModel, "opening" | "around" | "place" | "say">, older: readonly WeatherAlert[] = []): Near[] {
  if (o.example || o.kind === "unknown" || o.kind === "checking") return [];
  const all = [...new Map([...older, ...around].map((a) => [a.id, a])).values()];
  const left = new Set([...all, ...o.alerts].flatMap((a) => a.references ?? []));
  for (const a of [...o.alerts, o.storm?.alert]) if (a) left.add(a.id);
  const near = all.flatMap((alert): Near[] => {
    if (!alert.geometry || (alert.source ?? "nws") !== "nws" || !slabLevel(alert) || left.has(alert.id) || isOver(alert) || hasRun(alert, say.now) || isTest(alert) || startsAt(alert, say.now) != null || geometryContains(alert.geometry, place)) return [];
    const edge = nearest(alert.geometry, place);
    const km = haversineKm(place, edge);
    return km <= NEAR_KM ? [{ alert, km, edge }] : [];
  });
  // Of those from the older list nothing has been said.
  const told = o.notice?.about === "beside" || o.official?.is === "beside" ? near.filter((n) => n.km <= BESIDE_KM && around.some((a) => a.id === n.alert.id)) : [];
  const known = [...o.alerts.filter((a) => slabLevel(a)), ...told.map((n) => n.alert)];
  const [rank, kinds] = [Math.max(-1, ...known.map(dangerRank)), new Set(known.map(warningKind))];
  const news = near
    .filter((n) => !told.includes(n) && !kinds.has(warningKind(n.alert)) && (TORNADO.test(warningKind(n.alert)) || dangerRank(n.alert) > rank))
    .sort((a, b) => Number(TORNADO.test(warningKind(b.alert))) - Number(TORNADO.test(warningKind(a.alert))) || byDanger(a.alert, b.alert));
  const first = news.filter((n) => warningKind(n.alert) === warningKind(news[0]!.alert)).sort((a, b) => a.km - b.km)[0];
  if (!first) return [];
  const second = worst(first.alert) ? undefined : news.filter((n) => worst(n.alert)).sort((a, b) => a.km - b.km)[0];
  return second ? [first, second] : [first];
}

/** Its line: no color, and "particularly dangerous" by name, or of two tornado warnings nothing would say why the farther one is there too. An emergency has a name of its own. */
const titled = (near: WeatherAlert, say: OpeningModel["say"]) => {
  const row = alertRow(near, say);
  const pds = near.tags.includes("PDS") && !near.tags.some((x) => / EMERGENCY$/.test(x));
  return { ...row, level: null, name: pds ? `${row.name}: ${say.t("particularly dangerous situation")}` : row.name };
};

/**
 * "Flash Flood Warning until 2:45 AM. Its edge is 3 mi west of the point we check for Willimantic." Never that the place
 * isn't in it: a searched town is one point here, and part of the town may well be. A line in the frame's color, read out
 * when somebody comes to it and not before: it asks nobody to take cover. A press opens the warning's text. `Row`: the
 * page has it already, and brought along by this file it would be cut into one of its own.
 *
 * It stays until the warning's end when no newer list comes, and says when it was checked: gone, it would seem over.
 */
export function NearWarning({ model: m, Row }: { model: OpeningModel; Row: typeof AlertRow }) {
  const me = useAppStore((s) => s.location.source === "gps");
  const national = useNationalAlerts();
  const listed = national.data?.alerts ?? [];
  const at = national.data ? trueTime(knownAt(national)) : 0;
  const old = isOldList(at, m.say.now);
  return warningsBeside(m, old ? listed : []).map((near) => (
    <Row key={near.alert.id} row={titled(near.alert, m.say)} meaning={edgeLine(near, m, me, old && listed.some((a) => a.id === near.alert.id) ? at : 0)} />
  ));
}

/** `me`: the place is the phone's own position, which can be off by miles. `checkedAt`: said of an old list. */
export function edgeLine(near: Omit<Near, "alert">, m: Pick<OpeningModel, "place" | "say">, me: boolean, checkedAt = 0): string {
  const { t, units } = m.say;
  const place = placeInSentence(m.place.name) ?? t("your place");
  const vars = { place, distance: formatters(units).distanceKm(near.km), side: atSide(t(compassWord(bearingDeg(m.place, near.edge))), t) };
  // No position is good enough for a number then.
  const beside = near.km <= BESIDE_KM;
  const line = me
    ? beside
      ? t("Right beside you")
      : t("Its edge is {distance} {side} of where your phone last found you. Check the map", vars)
    : beside
      ? t("Right beside {place}", vars)
      : t("Its edge is {distance} {side} of the point we check for {place}. If you're out that way, check the map", vars);
  // The row has its own full stop for a screen reader.
  return checkedAt ? `${line}. ${lastChecked(checkedAt, m.say)!.replace(/([^m])\.$/, "$1")}` : line;
}
