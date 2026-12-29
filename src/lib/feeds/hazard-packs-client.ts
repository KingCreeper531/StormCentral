/** Puts the hazard map together in the browser from the server's packs (lib/hazard-packs.ts), and keeps them. */
import type { WeatherAlert } from "../api/types";
import { HttpError, retryOnce } from "../api/http";
import type { LatLon } from "../geo";
import { decodePack, PACK_ID_LENGTH, packsUrl, packUrl, touching, type Box, type HazardPacks, type PackRef } from "../hazard-packs";
import { afterMap } from "../early";
import "../zones/draw"; // tells the map how to draw what names zones
import { decodeZonePack } from "../zones/pack";
import type { HazardsResponse } from "./hazards";

/** The packs of each source that its last list named. Their alerts stay the same objects, so the map sees what's new. */
const kept = new Map<string, Map<string, Promise<WeatherAlert[]>>>();

/**
 * When nothing of any pack has come in for this long, one that's missing isn't waited for: the whole map is asked for
 * instead, so no alert waits behind it. Not how long a pack may take: on a slow line they share it and each takes long,
 * and the whole map, three times as much, would take longer still.
 */
const SILENT_MS = 10_000;
/** By the time since the page opened, which runs evenly when someone sets the device's clock. */
let heardAt = -Infinity;

/** Reads a pack's address; fails once all packs have gone silent. */
async function read(id: string, near: boolean, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const stop = new AbortController();
  const give = () => stop.abort(signal!.reason);
  if (signal?.aborted) give();
  signal?.addEventListener("abort", give, { once: true });
  const from = performance.now();
  let timer: ReturnType<typeof setTimeout>;
  const listen = () => {
    const quiet = performance.now() - Math.max(from, heardAt);
    if (quiet >= SILENT_MS) stop.abort(new DOMException("No pack is coming in", "TimeoutError"));
    else timer = setTimeout(listen, SILENT_MS - quiet);
  };
  listen();
  try {
    const res = await fetch(packUrl(id), { signal: stop.signal, priority: near ? "high" : "low" });
    heardAt = performance.now();
    if (!res.ok) throw new HttpError(`${res.status} ${res.statusText}`, res.status, packUrl(id));
    const parts: Uint8Array[] = [];
    let size = 0;
    for (const reader = res.body!.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      heardAt = performance.now();
      parts.push(value);
      size += value.length;
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    return bytes;
  } finally {
    clearTimeout(timer!);
    signal?.removeEventListener("abort", give);
  }
}

/** Whether these bytes are the ones the address stands for. Browsers only say so on a secure page, as ours is. */
async function isPack(id: string, bytes: Uint8Array<ArrayBuffer>): Promise<boolean> {
  if (!globalThis.crypto?.subtle) return true;
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
  return btoa(String.fromCharCode(...sum)).replaceAll("+", "-").replaceAll("/", "_").slice(0, PACK_ID_LENGTH) === id;
}

async function getPack(id: string, byZone: boolean, near: boolean, signal?: AbortSignal): Promise<WeatherAlert[]> {
  const bytes = await retryOnce(() => read(id, near, signal));
  if (!(await isPack(id, bytes))) throw new Error("That isn't the pack that was asked for");
  // Taking one apart is a few milliseconds of work: a tap between two doesn't wait for them all.
  await new Promise((r) => setTimeout(r, 0));
  return byZone ? decodeZonePack(bytes) : decodePack(bytes);
}

/** What a phone's radar shows of a place when it opens, and somewhat more. */
const viewAt = ({ lat, lon }: LatLon): Box => [lon - 5, lat - 4, lon + 5, lat + 4];

/**
 * One source's part of the map. `server` gives our server's list of packs (feeds/browser.ts). `part` gets what's near `near` as soon as
 * that is here, when there's more to come. Fails when a pack can't be had: the caller then asks for the whole.
 */
export async function hazardsFromPacks(
  source: string,
  server: (url: string) => Promise<unknown>,
  o: { near?: LatLon; part?: (data: HazardsResponse) => void; signal?: AbortSignal } = {},
): Promise<HazardsResponse> {
  const answer = (await server(packsUrl(source))) as HazardPacks | HazardsResponse;
  if (!("packs" in answer)) return answer;
  const { packs, count, byZone = false, ...rest } = answer;
  const before = kept.get(source) ?? new Map<string, Promise<WeatherAlert[]>>();
  const now = new Map<string, Promise<WeatherAlert[]>>();
  kept.set(source, now);
  const get = ({ id }: PackRef, near: boolean) => {
    let pack = now.get(id) ?? before.get(id);
    if (!pack) {
      pack = getPack(id, byZone, near, o.signal);
      pack.catch(() => now.delete(id)); // the next round asks again
    }
    now.set(id, pack);
    return pack;
  };
  const together = async (refs: PackRef[], near: boolean): Promise<HazardsResponse> => {
    const lists = refs.map((ref) => get(ref, near).then((alerts) => (ref.gone ? alerts.filter((_, i) => !ref.gone!.includes(i)) : alerts)));
    return { ...rest, alerts: (await Promise.all(lists)).flat().sort((a, b) => b.rank - a.rank), packed: true };
  };

  await afterMap();
  const near = o.near && viewAt(o.near);
  const first = near && o.part ? packs.filter((p) => touching(p.box, near)) : [];
  if (first.length && first.length < packs.length && packs.some((p) => !before.has(p.id))) o.part!({ ...(await together(first, true)), part: true });
  const all = await together(packs, false);
  if (all.alerts.length !== count) throw new Error("The packs don't add up to the list");
  return all;
}
