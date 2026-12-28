/**
 * What our server sends a browser, once the browser has opened it: the short names are explained above packNews in
 * lib/server/push/news.ts. A warning becomes what the National Weather Service would have sent, so that everything after
 * this, from which are news (alerting/told.ts) to the words of the notification (alerting/engine.ts), is the same as
 * after the page's own check. Android's side of it is PushMessage.java.
 */
import { normalizeAlert } from "../alerts";
import type { WeatherAlert } from "../api/types";
import { TOLD_TO } from "../hurricane-says";
import { haversineKm, ON_LINE_KM } from "../geo";
import { within, type Rings } from "../server/push/squares";

/** Older than this, it may be about a warning that has been cancelled or has moved on since. */
export const LATE_MS = 5 * 60_000;

/** What a hurricane's bulletin tells people to do comes as a number (`tellsIn` in lib/hurricane-says): a sentence it is read from again. */
export const TOLD_TO = ["", "Leave if evacuation orders are given.", "It is too late to leave.", "Move to upper floors.", "Remain sheltered."];

interface Known {
  at: number;
  /** The event (told.ts), or the message where that has no number. */
  event: string;
  alert: WeatherAlert;
}
export type PushMessage =
  | (Known & { kind: "warn"; /** Goes on, but ends at another time than was said. */ change: boolean; rings: Rings | null; zones: string[] })
  | { kind: "test"; at: number }
  | { kind: "check"; at: number }
  /** There's something, but not what: from a newer server, or cut short. */
  | { kind: "look" };

const EVENT = /^(\d{4})\.([A-Z]{4}\.[A-Z]{2}\.[A-Z]\.\d{4})$/;

type Packed = Record<string, unknown>;

const number = (o: Packed, key: string) => {
  const n = o[key];
  if (typeof n !== "number" || !Number.isFinite(n)) throw new Error(`${key} is no number`);
  return n;
};
const text = (o: Packed, key: string) => {
  const s = o[key];
  if (typeof s !== "string" || !s) throw new Error(`${key} is no text`);
  return s;
};

/** Seconds as "2026-12-23T12:00:00-06:00": the place's own time, for the words. */
function iso(seconds: number, minutes?: unknown): string {
  if (typeof minutes !== "number") return `${new Date(seconds * 1000).toISOString().slice(0, 19)}Z`;
  const local = new Date((seconds + minutes * 60) * 1000).toISOString().slice(0, 19);
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${local}${minutes < 0 ? "-" : "+"}${pad(Math.abs(minutes) / 60)}:${pad(Math.abs(minutes) % 60)}`;
}

function alertOf(o: Packed): WeatherAlert {
  const [event, id, name] = [text(o, "k"), text(o, "i"), text(o, "e")];
  const sent = number(o, "s");
  const f = Number(o.f ?? 0);
  const refs = (Array.isArray(o.r) ? o.r : []).filter((r): r is string => typeof r === "string").map((identifier) => ({ identifier }) as { identifier: string; sent?: string });
  const parameters: Record<string, string[]> = {};
  const [, year, number_] = EVENT.exec(event) ?? [];
  if (number_) {
    parameters.VTEC = [`/O.CON.${number_}.000000T0000Z-000000T0000Z/`];
    // Its number is one of the year it began in, which only an earlier message would show.
    if (Number(year) < new Date(sent * 1000).getUTCFullYear()) refs.push({ identifier: event, sent: `${year}-12-31T23:59:59Z` });
  }
  // Declared, unless our server says that it's one by its words only.
  const own = f & 3 & ~Number(o.m ?? 0);
  if (own & 1) parameters.tornadoDamageThreat = ["CATASTROPHIC"];
  if (own & 2) parameters.flashFloodDamageThreat = ["CATASTROPHIC"];
  const says = [
    f & 1 && "TORNADO EMERGENCY.",
    f & 2 && "FLASH FLOOD EMERGENCY.",
    f & 4 && "PARTICULARLY DANGEROUS SITUATION.",
    f & 8 && "UNTIL FURTHER NOTICE.",
    // A flood's own lines, from which its river and its crest are read. They say how bad it is, too.
    typeof o.b === "string" ? o.b : f & 768 && `* WHAT...${f & 512 ? "MAJOR" : "MODERATE"} FLOODING.`,
  ];
  if (f & 48) parameters.tornadoDetection = [f & 16 ? "OBSERVED" : "POSSIBLE"];
  if (f & 64) parameters[/thunderstorm/i.test(name) ? "thunderstormDamageThreat" : "flashFloodDamageThreat"] = ["CONSIDERABLE"];
  if (f & 128) parameters.thunderstormDamageThreat = ["DESTRUCTIVE"];
  const ends = o.x == null ? null : iso(number(o, "x"), o.u);
  return normalizeAlert({
    geometry: null,
    properties: {
      id,
      event: name,
      headline: typeof o.h === "string" ? o.h : null,
      // In the place's own time: "tomorrow" in the text goes by it.
      sent: iso(sent, o.b ? o.u : undefined),
      effective: iso(sent),
      ...(typeof o.o === "number" && { onset: iso(o.o, o.w ?? o.u) }),
      expires: ends ?? iso(sent),
      // It goes on until further notice, and this is only when the message runs out.
      ends: f & 8 ? null : ends,
      description: [says.filter(Boolean).join(" "), typeof o.l === "string" ? o.l : "", TOLD_TO[Number(o.q ?? 0)]].filter(Boolean).join("\n\n"),
      references: refs,
      parameters,
    },
  } as Parameters<typeof normalizeAlert>[0]);
}

function ringsIn(o: Packed): Rings | null {
  if (!Array.isArray(o.g)) return null;
  return (o.g as number[][]).map((ring) => {
    if (!Array.isArray(ring) || ring.length < 6 || ring.length % 2 || !ring.every(Number.isFinite)) throw new Error("no outline");
    return ring.flatMap((lat, i) => (i % 2 ? [] : [[ring[i + 1]!, lat]]));
  });
}

export function readPush(json: string | undefined): PushMessage {
  try {
    const o = JSON.parse(json ?? "") as Packed;
    const kind = o.t;
    if (o.v !== 1 || o.p) return { kind: "look" };
    const at = number(o, "at");
    if (kind === "test" || kind === "check") return { kind, at };
    if (kind !== "warn") return { kind: "look" };
    const codes = (list: unknown, before = "") => (Array.isArray(list) ? list.map((c) => before + String(c)) : []);
    const [rings, zones] = [ringsIn(o), [...codes(o.z), ...codes(o.y, "fire/")]];
    if (!rings?.length && !zones.length) return { kind: "look" };
    number(o, "x");
    return { kind, at, event: text(o, "k"), alert: alertOf(o), change: o.c === 1, rings, zones };
  } catch {
    return { kind: "look" };
  }
}

/** Whether a place is in its area, as on the page (lib/geo `outlineHolds`: on its line counts); null when it goes by zones and the place's aren't known. */
export function covers(m: { rings: Rings | null; zones: string[] }, place: { lat: number; lon: number }, zones: readonly string[] | undefined): boolean | null {
  if (m.rings) return within(m.rings, place.lat, place.lon) || kmToEdge(m.rings, place) <= ON_LINE_KM;
  return zones ? m.zones.some((z) => zones.includes(z)) : null;
}

/** How far a place is from the outline, in km. */
export function kmToEdge(rings: Rings, place: { lat: number; lon: number }): number {
  const shrink = Math.cos((place.lat * Math.PI) / 180);
  const near = (lon: number) => (lon - 360 * Math.round((lon - place.lon) / 360) - place.lon) * shrink;
  let best = Infinity;
  for (const ring of rings) {
    ring.forEach(([lon = 0, lat = 0], i) => {
      const [lon2 = 0, lat2 = 0] = ring[(i + 1) % ring.length]!;
      const [x, y, dx, dy] = [near(lon), lat - place.lat, near(lon2) - near(lon), lat2 - lat];
      const along = Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy || 1)));
      const at = { lat: place.lat + y + along * dy, lon: place.lon + (x + along * dx) / shrink };
      best = Math.min(best, haversineKm(place, at));
    });
  }
  return best;
}
