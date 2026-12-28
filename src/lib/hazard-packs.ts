/**
 * The hazard map in packs: how it travels from the server to a browser.
 *
 * As one JSON answer the map weighed 400 to 500 kB, nearly all of it outlines written out in digits, and a page that
 * stayed open got all of it again each time one alert in the country changed. An alert hardly ever changes, though: a new one
 * comes in its place, and one whose end changes goes into a new pack. So the server lays alerts in packs that never change either, and the answer only says which packs
 * there are and which alerts in them are over. A browser gets each pack once (server/hazard-packs.ts makes them,
 * feeds/hazard-packs-client.ts puts them together).
 *
 * In a pack the outlines are whole numbers: the steps from corner to corner in hundredths or thousandths of a degree,
 * whichever the outline is rounded to, a byte or two each. Nothing is simplified or rounded here. What comes out is
 * number for number what went in, and an outline that isn't rounded that way travels as JSON.
 */
import type { WeatherAlert } from "./api/types";
import type { HazardsResponse } from "./feeds/hazards";
import type { PolygonalGeometry } from "./geo";

/** [west, south, east, north] */
export type Box = readonly [number, number, number, number];

export interface PackRef {
  id: string;
  box: Box;
  /** Places in the pack of the alerts that are over. */
  gone?: number[];
}

/** What `/api/hazards?…&as=packs` answers. A server that has no packs answers with the alerts themselves. */
export interface HazardPacks extends Omit<HazardsResponse, "alerts"> {
  packs: PackRef[];
  /** The packs name zones and bring their shapes along (lib/zones/pack.ts). */
  byZone?: true;
  /** How many alerts that makes, without those that are over. */
  count: number;
}

/** A pack's address is made from what's in it: the start of its SHA-1, as base64url. */
export const PACK_ID_LENGTH = 16;
export const packsUrl = (sources: string) => `/api/hazards?sources=${sources}&as=${sources === "nws" ? "zones" : "packs"}`;
export const packUrl = (id: string) => `/api/hazards?pack=${id}`;

type Ring = number[][];

/** Hundredths or thousandths of a degree, when every number of the outline is a whole one in them; else null. */
function scaleOf(ring: Ring): 100 | 1000 | null {
  let scale: 100 | 1000 = 100;
  for (const p of ring) {
    if (p.length !== 2) return null;
    for (const v of p) {
      if (scale === 100 && Math.round(v * 100) / 100 !== v) scale = 1000;
      if (scale === 1000 && Math.round(v * 1000) / 1000 !== v) return null;
    }
  }
  return scale;
}

const polygonsOf = (g: PolygonalGeometry): Ring[][] => (g.type === "Polygon" ? [g.coordinates as Ring[]] : (g.coordinates as Ring[][]));
const isClosed = (ring: Ring) => ring.length > 1 && ring[0]![0] === ring.at(-1)![0] && ring[0]![1] === ring.at(-1)![1];

export function encodePack(alerts: readonly WeatherAlert[]): Uint8Array<ArrayBuffer> {
  const bytes: number[] = [];
  const count = (n: number) => {
    for (; n > 127; n = Math.floor(n / 128)) bytes.push((n % 128) | 128);
    bytes.push(n);
  };
  const step = (n: number) => count(n < 0 ? -2 * n - 1 : 2 * n);
  let at = [0, 0]; // the corner before, in thousandths
  const texts = alerts.map((alert) => {
    const g = alert.geometry;
    // One without a type names zones (lib/zones/pack.ts): it goes as it is.
    if (!g?.type || !polygonsOf(g).every((rings) => rings.every(scaleOf))) return alert;
    const polygons = polygonsOf(g);
    count(polygons.length * 2 + (g.type === "Polygon" ? 1 : 0));
    for (const rings of polygons) {
      count(rings.length);
      for (const ring of rings) {
        const scale = scaleOf(ring)!;
        const closed = isClosed(ring);
        const corners = closed ? ring.slice(0, -1) : ring;
        count(corners.length * 4 + (closed ? 2 : 0) + (scale === 100 ? 1 : 0));
        let [x, y] = at.map((v) => Math.round((v * scale) / 1000)) as [number, number];
        for (const [lon, lat] of corners as [number, number][]) {
          const [nx, ny] = [Math.round(lon * scale), Math.round(lat * scale)];
          step(nx - x);
          step(ny - y);
          [x, y] = [nx, ny];
        }
        at = [(x * 1000) / scale, (y * 1000) / scale];
      }
    }
    return { ...alert, geometry: 1 };
  });
  const text = new TextEncoder().encode(JSON.stringify(texts));
  const out = new Uint8Array(4 + text.length + bytes.length);
  new DataView(out.buffer).setUint32(0, text.length);
  out.set(text, 4);
  out.set(bytes, 4 + text.length);
  return out;
}

export function decodePack(pack: Uint8Array): WeatherAlert[] {
  const length = new DataView(pack.buffer, pack.byteOffset).getUint32(0);
  let i = 4 + length;
  const texts = JSON.parse(new TextDecoder().decode(pack.subarray(4, i))) as (Omit<WeatherAlert, "geometry"> & { geometry: PolygonalGeometry | 1 | null })[];
  const count = () => {
    let n = 0;
    for (let unit = 1; ; unit *= 128) {
      if (i >= pack.length) throw new Error("The pack ends too early");
      const b = pack[i++]!;
      n += (b & 127) * unit;
      if (b < 128) return n;
    }
  };
  const step = () => {
    const n = count();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  let at = [0, 0];
  const ring = (): Ring => {
    const head = count();
    const scale = head & 1 ? 100 : 1000;
    let [x, y] = at.map((v) => Math.round((v * scale) / 1000)) as [number, number];
    const out: Ring = [];
    for (let n = Math.floor(head / 4); n > 0; n--) {
      x += step();
      y += step();
      out.push([x / scale, y / scale]);
    }
    at = [(x * 1000) / scale, (y * 1000) / scale];
    if (head & 2) out.push([...out[0]!]);
    return out;
  };
  return texts.map((alert) => {
    if (alert.geometry !== 1) return alert as WeatherAlert;
    const head = count();
    const polygons = Array.from({ length: Math.floor(head / 2) }, () => Array.from({ length: count() }, ring));
    return { ...alert, geometry: (head & 1 ? { type: "Polygon", coordinates: polygons[0]! } : { type: "MultiPolygon", coordinates: polygons }) as PolygonalGeometry };
  });
}

/** The box around an outline, and how many corners it has. */
export function measure(g: PolygonalGeometry | null): { box: Box; points: number } {
  let [w, s, e, n, points] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  for (const rings of g ? polygonsOf(g) : [])
    for (const ring of rings)
      for (const [x, y] of ring as [number, number][]) {
        points++;
        if (x < w) w = x;
        if (x > e) e = x;
        if (y < s) s = y;
        if (y > n) n = y;
      }
  return { box: [w, s, e, n], points };
}

export const touching = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
