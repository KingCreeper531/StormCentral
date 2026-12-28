import { HttpError } from "../api/http";
import { gaugeFacts, type GaugeFacts, type RawFlow, type RawGauge } from "../gauge-post/post";
import { GAUGE_POST_ON } from "../gauge-post/switch";
import { cached } from "./cache";
import type { Feed } from "./types";
import { badParams, parseLatLon, upstreamJson } from "./upstream";

/** NOAA's National Water Prediction Service, as for the list of gauges (./flood-gauges). */
const NWPS = "https://api.water.noaa.gov/nwps/v1";
const MIN = 60_000;
/** So far around the warned area's middle its gauge can stand. */
const AROUND_DEG = 0.6;

const plain = (s: string) => words(s).join("");
const words = (s: string) => s.toLowerCase().replace(/['’.]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
/** Whether these words stand in there, whole and one after the other: "Lock and Dam 2" isn't in "Lock and Dam 22". */
const holds = (all: string[], some: string[]) => all.some((_, i) => some.every((w, k) => all[i + k] === w));
const SIDES = ["above", "below"];
/** The gauge a warning names, "Passaic River at Pine Brook": both the river and the place, or none. `how` ("at", "near") tells two apart. */
export function gaugeNamed(raw: unknown, river: string, place: string, how = ""): string | null {
  const list = (raw as { gauges?: RawGauge[] } | null)?.gauges;
  if (!Array.isArray(list) || !plain(river) || !plain(place)) return null;
  const named = list.filter((g) => {
    const [name, first] = [words(g.name ?? ""), words(river)];
    const rest = name.slice(first.length);
    // "below Big Dam" isn't "above Big Dam", even when only that one is near.
    const told = words(`${how} ${place}`);
    return first.every((w, i) => name[i] === w) && holds(rest, words(place)) && SIDES.every((w) => rest.includes(w) === told.includes(w));
  });
  // "Olmsted Lock and Dam Headwater" and "… Tailwater": two, and nobody can say which.
  const whole = named.filter((g) => plain(g.name ?? "") === plain(river + how + place));
  const one = named.length === 1 ? named : whole;
  return one.length === 1 ? (one[0]!.lid ?? null) : null;
}

/** `lid`, or `river` and `place` (and `how` it lies there) with `lat` & `lon` near it: one river gauge with its level, forecast and flood stages. */
export const gaugePostFeed: Feed<GaugeFacts> = {
  path: "/api/gauge",
  maxAge: 300,
  async load(sp) {
    if (!GAUGE_POST_ON) throw new HttpError("Not found", 404);
    let lid = sp.get("lid")?.toUpperCase() ?? "";
    const [river, place, near] = [sp.get("river") ?? "", sp.get("place") ?? "", parseLatLon(sp)];
    if (!lid && near && river && place && river.length <= 60 && place.length <= 60) {
      const [lat, lon] = [Math.round(near.lat * 10) / 10, Math.round(near.lon * 10) / 10];
      const q = `bbox.xmin=${(lon - AROUND_DEG).toFixed(2)}&bbox.ymin=${(lat - AROUND_DEG).toFixed(2)}&bbox.xmax=${(lon + AROUND_DEG).toFixed(2)}&bbox.ymax=${(lat + AROUND_DEG).toFixed(2)}&srid=EPSG_4326`;
      lid = gaugeNamed(await cached(`gauges-near:${lat}:${lon}`, 60 * MIN, () => upstreamJson(`${NWPS}/gauges?${q}`, { timeoutMs: 20_000, picked: true })), river, place, (sp.get("how") ?? "").slice(0, 8)) ?? "";
      if (!lid) throw new HttpError("Not found", 404);
    }
    if (!/^[A-Z0-9]{5}$/.test(lid)) throw badParams("lid, or river, place, lat and lon required");
    const [gauge, flow] = await Promise.all([
      cached(`gauge:${lid}`, 60 * MIN, () => upstreamJson<RawGauge>(`${NWPS}/gauges/${lid}`, { timeoutMs: 20_000, picked: true })),
      cached(`gauge-flow:${lid}`, 5 * MIN, () => upstreamJson<RawFlow>(`${NWPS}/gauges/${lid}/stageflow`, { timeoutMs: 20_000, picked: true })),
    ]);
    // How old a level is and what is still ahead, the page works out itself: it may stay open for hours.
    const facts = gaugeFacts(gauge, flow, Date.now());
    if (!facts) throw new HttpError("Not found", 404);
    return facts;
  },
};
