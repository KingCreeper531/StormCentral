import { HttpError } from "../api/http";
import { haversineKm, type LatLon } from "../geo";
import { WATER_KM, type WaterGauge, type WaterKind, type WaterTempsResponse } from "../science/water-gauges";
import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";

/**
 * Water temperatures of all US gauges at once: what they send the National Weather Service, newest values, by way of the
 * Iowa Environmental Mesonet (one answer of 260 KB). It has no names and no word on which gauge is broken; those come
 * with the app (water-gauges-data.ts), and a gauge that isn't there isn't used.
 */
const NOW = "https://mesonet.agron.iastate.edu/api/1/shef_currents.json?pe=TW&duration=I&days=1";

interface Raw {
  data?: { station?: string; utc_valid?: string; value?: number | null; lat?: number; lon?: number }[];
}
type Gauge = Omit<WaterGauge, "km"> & LatLon;

/** °F, as they come. Outside is a sensor that's broken or out of the water. */
const isWater = (f: number) => f >= 30.5 && f <= 104;

export function parseWaterTemps(raw: Raw, known: ReadonlyMap<string, { name: string; kind: WaterKind | null }>): Gauge[] {
  if (!Array.isArray(raw?.data)) throw new HttpError("Unrecognised list of water temperatures", 502);
  return raw.data.flatMap(({ station, utc_valid, value, lat, lon }) => {
    const gauge = known.get(station ?? "");
    const at = Date.parse(utc_valid ?? "");
    if (!gauge || !Number.isFinite(at) || typeof value !== "number" || !isWater(value) || typeof lat !== "number" || typeof lon !== "number") return [];
    return [{ id: station!, ...gauge, lat, lon, tempC: Math.round(((value - 32) / 1.8) * 10) / 10, at }];
  });
}

/** Where the gauges are that send something `parseWaterTemps` leaves out: USGS's list may have the same ones, and doesn't say so. */
export const leftOut = (raw: Raw, used: readonly Gauge[]): LatLon[] => {
  const ids = new Set(used.map((g) => g.id));
  return (raw.data ?? []).flatMap(({ station, lat, lon }) => (!ids.has(station ?? "") && typeof lat === "number" && typeof lon === "number" ? [{ lat, lon }] : []));
};

/** The nearest three, and the nearest of each kind. */
export function gaugesNear(all: readonly Gauge[], p: LatLon): WaterGauge[] {
  const near = all
    .filter((g) => Math.abs(g.lat - p.lat) < 0.6)
    .map(({ lat, lon, ...g }) => ({ ...g, km: Math.round(haversineKm(p, { lat, lon }) * 10) / 10 }))
    .filter((g) => g.km <= WATER_KM)
    .sort((a, b) => a.km - b.km);
  return near.filter((g, i) => i < 3 || (g.kind && near.findIndex((x) => x.kind === g.kind) === i));
}

async function knownGauges() {
  const { WATER_GAUGES } = await import("./water-gauges-data");
  return new Map(
    Object.entries(WATER_GAUGES).flatMap(([kind, list]) =>
      list.split("|").map((x) => [x.slice(0, x.indexOf(" ")), { name: x.slice(x.indexOf(" ") + 1), kind: (kind || null) as WaterKind | null }] as const),
    ),
  );
}

/** `lat` & `lon`: gauges within 40 miles with the water's temperature, how old it is, and what kind of water. */
export const waterTempsFeed: Feed<WaterTempsResponse> = {
  path: "/api/water-temps",
  maxAge: 900,
  async load(sp) {
    const p = parseLatLon(sp);
    if (!p) throw badParams("lat/lon required");
    // Each value has its own time, and the page leaves out the old ones.
    const all = await cached("water-temps", 40 * 60_000, async () => {
      const raw = await upstreamJson<Raw>(NOW, { timeoutMs: 20_000 });
      const gauges = parseWaterTemps(raw, await knownGauges());
      return { gauges, out: leftOut(raw, gauges) };
    }, { staleMs: 2 * 3_600_000 });
    return { gauges: gaugesNear(all.gauges, p), leftOut: all.out.filter((g) => Math.abs(g.lat - p.lat) < 0.6 && haversineKm(p, g) <= WATER_KM + 1).map((g) => [g.lat, g.lon]) };
  },
};
