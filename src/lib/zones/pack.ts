/**
 * A pack of alerts (lib/hazard-packs.ts) that names zones instead of writing out their outlines, with the shapes of the
 * zones it names, each once. Everything needed is in the pack: nothing else has to be there for an alert to be drawn.
 * Only the finer shapes for close up are files of their own (`files`), and without those the pack's stay.
 */
import type { WeatherAlert } from "../api/types";
import type { PolygonalGeometry } from "../geo";
import { decodePack, encodePack } from "../hazard-packs";
import { packer, unpacker } from "./coder";
import { outlineOf, readShapes, type Shapes, shapesOf, writeShapes } from "./format";
import { type PackZones, type Parts, setParts, together } from "./parts";

export interface ZoneBook {
  build: string;
  shapes: Shapes;
  /** The file for close up that has a zone. */
  fileOf(zone: number): number;
}

const addressOf = (id: string) => `https://api.weather.gov/alerts/${id}`;

interface Named {
  z: number[];
  /** What of it is no zone: which of the outlines behind the alerts. */
  r?: number;
}
interface Head {
  build: string;
  /** Lengths in bytes: of the alerts, which come next. The shapes are the rest. */
  alerts: number;
  /** So many of them are only outlines. */
  rests: number;
  /** For each zone in the pack, in order, which file for close up has it: by how much its number is above the last one's. */
  files: number[];
}

/** `apart`: zones of every alert there is, so that cells one of them tells apart stay apart, in whatever pack it is. */
export function encodeZonePack(alerts: readonly WeatherAlert[], parts: (a: WeatherAlert) => Parts | undefined, book: ZoneBook, apart: ReadonlySet<number> = new Set()): Uint8Array<ArrayBuffer> {
  const wanted = new Set<number>();
  const rests: PolygonalGeometry[] = [];
  const texts = alerts.map((alert) => {
    // Nearly every one's address is made of its id.
    const a = alert.url === addressOf(alert.id) ? { ...alert, url: 1 as unknown as string } : alert;
    const p = parts(alert);
    if (!p || p.build !== book.build) return a;
    for (const z of p.zones) wanted.add(z);
    const named: Named = { z: [...p.zones], ...(p.rest && { r: rests.push(p.rest) - 1 }) };
    return { ...a, geometry: named as unknown as PolygonalGeometry };
  });
  const zones = [...wanted].sort((a, b) => a - b);
  const body = encodePack([...texts, ...rests.map((geometry) => ({ geometry }) as WeatherAlert)]);
  const shapes = packer();
  writeShapes(shapes, shapesOf(book.shapes, zones, new Set([...apart, ...zones])));
  const head: Head = { build: book.build, alerts: body.length, rests: rests.length, files: zones.map((z, i) => book.fileOf(z) - (i ? book.fileOf(zones[i - 1]!) : 0)) };
  const numbers = shapes.bytes();
  const text = new TextEncoder().encode(JSON.stringify(head));
  const out = new Uint8Array(4 + text.length + body.length + numbers.length);
  new DataView(out.buffer).setUint32(0, text.length);
  out.set(text, 4);
  out.set(body, 4 + text.length);
  out.set(numbers, 4 + text.length + body.length);
  return out;
}

const isNamed = (g: unknown): g is Named => Array.isArray((g as Named | null)?.z);

export function decodeZonePack(pack: Uint8Array): WeatherAlert[] {
  const length = new DataView(pack.buffer, pack.byteOffset).getUint32(0);
  const head = JSON.parse(new TextDecoder().decode(pack.subarray(4, 4 + length))) as Head;
  const from = 4 + length;
  const all = decodePack(pack.subarray(from, from + head.alerts));
  const alerts = all.slice(0, all.length - head.rests);
  const shapes = readShapes(unpacker(pack.subarray(from + head.alerts)));
  let file = 0;
  const zones: PackZones = { shapes, files: new Map([...shapes.zones.keys()].map((z, i) => [z, `/zones/${head.build}/${(file += head.files[i]!)}.bin`])) };
  /** Zones have the same outline in each alert that names them. */
  const outlines = new Map<number, PolygonalGeometry | null>();
  const outline = (z: number) => {
    let got = outlines.get(z);
    if (got === undefined) {
      const cells = shapes.zones.get(z);
      if (!cells) throw new Error("The pack lacks a zone it names");
      outlines.set(z, (got = outlineOf(shapes, cells)));
    }
    return got;
  };
  return alerts.map((packed) => {
    const a = (packed.url as unknown) === 1 ? { ...packed, url: addressOf(packed.id) } : packed;
    const g: unknown = a.geometry;
    if (!isNamed(g)) return a;
    const rest = g.r === undefined ? null : all[alerts.length + g.r]!.geometry;
    const alert: WeatherAlert = { ...a, geometry: together([...g.z.map(outline), rest]) };
    setParts(alert, { build: head.build, zones: g.z, rest }, zones);
    return alert;
  });
}
