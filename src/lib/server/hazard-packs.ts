import "server-only";
import { createHash } from "node:crypto";
import type { WeatherAlert } from "../api/types";
import type { HazardsResponse } from "../feeds/hazards";
import { partsOf, sameParts } from "../zones/parts";
import { decodeZonePack, encodeZonePack } from "../zones/pack";
import { zoneBook } from "./zone-shapes";
import { decodePack, encodePack, measure, PACK_ID_LENGTH, type Box, type HazardPacks, type PackRef } from "../hazard-packs";

/**
 * Lays the hazard map's alerts in packs (lib/hazard-packs.ts). A pack never changes, so whoever has it is done with it:
 * - What's there at first is cut by region, so a phone can get the packs around its place first.
 * - New alerts get a pack of their own, a few kilobytes. When a dozen of those have come together they're laid anew.
 * - A pack that has mostly ended is given up, and what's left of it goes with the new ones.
 */
interface Alert {
  key: string;
  alert: WeatherAlert;
  box: Box;
  weight: number;
}
interface Pack {
  id: string;
  alerts: Alert[];
  box: Box;
  weight: number;
}

/** Outline corners in one pack, about a byte each once compressed: small enough to get those in view first, large enough to be few. */
const FULL = 28_000;
/** What an alert's words weigh, in corners. */
const WORDS = 40;
/** A pack below this counts as a small one, and this many of them are laid together. */
const SMALL = FULL / 4;
const MAX_SMALL = 12;
/** A pack still can be asked for this long after it was last listed: Cloudflare or a slow phone may have the older list. */
const KEEP_MS = 10 * 60_000;

/** Packs by id, as bytes, and until when they're kept. */
const bodies = new Map<string, { bytes: Uint8Array<ArrayBuffer>; until: number }>();
export const packBody = (id: string) => bodies.get(id)?.bytes;

/**
 * How a source's packs are written: outlines in full, or by zone where the shapes of the zones are known (lib/zones/pack.ts).
 * Pages opened before there were zones go on asking for the first until they're loaded anew.
 */
interface Kind {
  /** `out`: all alerts there are. */
  encode(alerts: WeatherAlert[], out: readonly WeatherAlert[]): Uint8Array<ArrayBuffer>;
  decode(bytes: Uint8Array): WeatherAlert[];
}
const FULLY: Kind = { encode: encodePack, decode: decodePack };
export const BY_ZONE: Kind = { encode: (alerts, out) => encodeZonePack(alerts, partsOf, zoneBook()!, new Set(out.flatMap((a) => partsOf(a)?.zones ?? []))), decode: decodeZonePack };
/** What a source's packs by zone go by in the file and here. */
const zoned = (source: string) => `${source}+zones`;
const kindOf = (name: string) => (name.endsWith("+zones") ? BY_ZONE : FULLY);

const known = new WeakMap<WeatherAlert, Alert>();
/** An alert by what it says and where: the same one read anew is the same one (other countries' lists are new objects each time). */
function read(alert: WeatherAlert): Alert {
  const before = known.get(alert);
  if (before) return before;
  const { box, points } = measure(alert.geometry);
  const parts = partsOf(alert);
  // By its zones where it has some: read back from the file, their outlines are a little other ones than the service cuts.
  const said = parts ? { ...alert, geometry: parts } : alert;
  const got = { key: createHash("sha1").update(JSON.stringify(said)).digest("base64url"), alert, box, weight: points + WORDS };
  known.set(alert, got);
  return got;
}

const around = (alerts: readonly Alert[]): Box =>
  alerts.reduce<Box>(([w, s, e, n], { box: b }) => [Math.min(w, b[0]), Math.min(s, b[1]), Math.max(e, b[2]), Math.max(n, b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
const weigh = (alerts: readonly Alert[]) => alerts.reduce((sum, a) => sum + a.weight, 0);

/** Neighbours together: halved across its longer side until each part fits a pack. */
function cut(alerts: Alert[]): Alert[][] {
  const total = weigh(alerts);
  if (total <= FULL || alerts.length < 2) return alerts.length ? [alerts] : [];
  const middle = (a: Alert, side: 0 | 1) => (a.box[side] + a.box[side + 2]!) / 2;
  const spread = (side: 0 | 1) => Math.max(...alerts.map((a) => middle(a, side))) - Math.min(...alerts.map((a) => middle(a, side)));
  const side = spread(0) >= spread(1) ? 0 : 1;
  const sorted = [...alerts].sort((a, b) => middle(a, side) - middle(b, side));
  let at = 0;
  for (let sum = 0; at < sorted.length - 1 && sum < total / 2; at++) sum += sorted[at]!.weight;
  return [...cut(sorted.slice(0, at)), ...cut(sorted.slice(at))];
}


function packOf(bytes: Uint8Array<ArrayBuffer>, alerts: Alert[]): Pack {
  const id = createHash("sha1").update(bytes).digest("base64url").slice(0, PACK_ID_LENGTH);
  bodies.set(id, { bytes, until: Infinity });
  return { id, alerts, box: around(alerts), weight: weigh(alerts) };
}

/** Keeps the packs of one list of sources. `from`: packs it had before the server was started anew. */
export function hazardPacker(from: readonly SavedPack[] = [], kind: Kind = FULLY) {
  const lay = (alerts: Alert[], out: readonly WeatherAlert[]): Pack => packOf(kind.encode(alerts.map((a) => a.alert), out), alerts);
  let packs: Pack[] = from.map(({ bytes, alerts }) => packOf(bytes, alerts.map(read)));
  /** The first whole list is cut anew: before it, the alerts came in helpings, the most dangerous first. */
  let whole = packs.length > 0;
  let last: { from: HazardsResponse; answer: HazardPacks } | undefined;

  function pack(data: HazardsResponse): HazardPacks {
    if (last?.from === data) return last.answer;
    const { alerts, ...rest } = data;
    if (!whole && !data.failed.length) {
      whole = true;
      packs = [];
    }
    const open = new Map(alerts.map((a) => read(a)).map((a) => [a.key, a]));
    const listed: { pack: Pack; left: Alert[]; gone: number[] }[] = [];
    let small = 0;
    /** Nothing in them is listed, by a list that isn't whole: kept for the one that is. */
    const waiting: Pack[] = [];
    for (const p of packs) {
      const left: Alert[] = [];
      const gone: number[] = [];
      p.alerts.forEach((a, i) => (open.delete(a.key) ? left.push(a) : gone.push(i)));
      if (data.failed.length && !left.length) waiting.push(p);
      else if (!data.failed.length && weigh(left) * 2 < p.weight) for (const a of left) open.set(a.key, a);
      else {
        listed.push({ pack: p, left, gone });
        if (p.weight < SMALL) small++;
      }
    }
    if (open.size && small >= MAX_SMALL) {
      for (const l of listed.filter((l) => l.pack.weight < SMALL)) {
        listed.splice(listed.indexOf(l), 1);
        for (const a of l.left) open.set(a.key, a);
      }
    }
    for (const group of cut([...open.values()])) listed.push({ pack: lay(group, alerts), left: group, gone: [] });

    const now = Date.now();
    const still = new Set([...waiting, ...listed.map((l) => l.pack)].map((p) => p.id));
    for (const p of packs) if (!still.has(p.id)) bodies.get(p.id)!.until = now + KEEP_MS;
    for (const id of still) bodies.get(id)!.until = Infinity;
    for (const [id, b] of bodies) if (b.until < now) bodies.delete(id);
    packs = [...waiting, ...listed.map((l) => l.pack)];
    const refs = listed.map(({ pack: { id, box }, gone }): PackRef => ({ id, box: box.map((v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0)) as unknown as Box, ...(gone.length && { gone }) }));
    last = { from: data, answer: { ...rest, ...(kind === BY_ZONE && { byZone: true as const }), packs: refs, count: listed.reduce((n, l) => n + l.left.length, 0) } };
    return last.answer;
  }
  return Object.assign(pack, { packs: () => packs.map((p) => p.id), alerts: () => packs.flatMap((p) => p.alerts.map((a) => a.alert)) });
}

/** A pack as it's kept: its bytes, and what's in it. */
export interface SavedPack {
  bytes: Uint8Array<ArrayBuffer>;
  alerts: WeatherAlert[];
}

const packers = new Map<string, ReturnType<typeof hazardPacker>>();
let changed: (() => void) | undefined;

/** A source's list in packs. */
export function inPacks(source: string, data: HazardsResponse, byZone = false): HazardPacks {
  const name = byZone && zoneBook() ? zoned(source) : source;
  let packer = packers.get(name);
  if (!packer) packers.set(name, (packer = hazardPacker([], kindOf(name))));
  const before = packer.packs().join();
  const answer = packer(data);
  if (packer.packs().join() !== before) changed?.();
  return answer;
}

/** For the file that outlives a restart (hazard-packs-file.ts): all packs there are, each source's in order, and who hears of new ones. */
export const allPacks = (): Record<string, Uint8Array[]> => ({
  ...Object.fromEntries([...packers].map(([name, p]) => [name, p.packs().map((id) => bodies.get(id)!.bytes)])),
  // As the service cut them, for whoever asks for the whole map: the packs by zone only have the zones' own outlines.
  ...Object.fromEntries([...packers].filter(([name]) => kindOf(name) === BY_ZONE).map(([name, p]) => [name.replace("+zones", "+cut"), [encodePack(p.alerts().filter(partsOf).map(({ id, geometry }) => ({ id, geometry }) as WeatherAlert))]])),
});
export const onNewPacks = (tell: () => void) => void (changed = tell);
export function restorePacks(sources: Record<string, Uint8Array<ArrayBuffer>[]>): Record<string, WeatherAlert[]> {
  // All are read before any counts: a broken one means that none is used.
  const cuts = new Map((sources["nws+cut"] ?? []).flatMap((bytes) => decodePack(bytes).map((a) => [a.id, a.geometry] as const)));
  const saved = Object.entries(sources).flatMap(([name, packs]) => {
    if (name.endsWith("+cut")) return [];
    const kind = kindOf(name);
    const read = packs.map((bytes): SavedPack => ({ bytes, alerts: kind.decode(bytes).map((a) => (partsOf(a) && cuts.has(a.id) ? sameParts(a, { ...a, geometry: cuts.get(a.id)! }) : a)) }));
    // Made with other shapes than ours now: their numbers mean other zones.
    const ours = kind === FULLY || (zoneBook() && read.every((p) => p.alerts.every((a) => (partsOf(a)?.build ?? zoneBook()!.build) === zoneBook()!.build)));
    // The US map in full says nothing of zones: taken from there, its alerts would never be drawn by them.
    if (name === "nws" && zoneBook()) return [];
    return ours ? [[name, packs.length ? read : [], kind] as const] : [];
  });
  // An alert that is there both ways is the one that knows its zones.
  saved.sort((a, b) => Number(b[2] === BY_ZONE) - Number(a[2] === BY_ZONE));
  for (const [name, packs, kind] of saved) if (packs.length) packers.set(name, hazardPacker(packs, kind));
  const out: Record<string, WeatherAlert[]> = {};
  for (const [name, packs] of saved) (out[name.replace("+zones", "")] ??= []).push(...packs.flatMap((p) => p.alerts));
  return out;
}
