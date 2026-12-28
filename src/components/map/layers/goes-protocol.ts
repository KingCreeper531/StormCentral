import { addProtocol } from "maplibre-gl";
import { lonLatOf, satelliteSees } from "@/lib/radar/satellite-there";

const SCHEME = "goes";
let started = false;

/** An empty tile of 256 pixels has 334 bytes, a black one 914. */
const EMPTY_BYTES = 400;

/** One GIBS picture. It comes piece by piece: where a tile the satellite sees is still empty, that's a failure, not a clear sky. */
export async function goesTile(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error(`GIBS ${res.status}`);
  const data = await res.arrayBuffer();
  if (data.byteLength < EMPTY_BYTES && inSight(url)) throw new Error("GIBS hasn't got this tile yet");
  return data;
}

/** Whether all of the tile lies where the satellite sees: past the Earth's edge an empty one is right. */
function inSight(url: string): boolean {
  const [w, s, e, n] = (/BBOX=([^&]*)/.exec(url)?.[1] ?? "").split(",").map(Number) as [number, number, number, number];
  const sat = url.includes("LAYERS=GOES-West") ? "west" : "east";
  return [[w, s], [w, n], [e, s], [e, n]].every(([x, y]) => satelliteSees(sat, ...lonLatOf(x!, y!)));
}

/** The address MapLibre is given for such tiles. */
export function throughGoes(tileUrl: string): string {
  if (!started) addProtocol(SCHEME, async ({ url }, { signal }) => ({ data: await goesTile(url.slice(SCHEME.length + 3), signal) }));
  started = true;
  return `${SCHEME}://${tileUrl}`;
}
