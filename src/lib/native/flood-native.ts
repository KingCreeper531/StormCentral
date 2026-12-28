import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { USER_AGENT } from "../feeds/upstream";
import { askFema } from "../flood-zones/fema";
import { MASK_ZOOM } from "../flood-zones/mask";
import { packZones } from "../flood-zones/mask-pack";

/** The flood zones in the Android app, which has no server: the phone asks FEMA itself, through the platform's HTTP stack, and reads the picture the same way. */
const TIMEOUT_MS = 30_000;
/** No new try after this. */
const TRY_UNTIL_MS = 45_000;

async function get(url: string, responseType: "blob" | "json") {
  const res = await CapacitorHttp.get({ url, responseType, headers: { "User-Agent": USER_AGENT }, connectTimeout: TIMEOUT_MS, readTimeout: TIMEOUT_MS });
  if (res.status !== 200) throw new Error(`FEMA answered ${res.status}`);
  return res.data as unknown;
}

/** One of a map server's pictures. */
export async function pixels(url: string) {
  // Binary answers come base64-encoded.
  const data = await get(url, "blob");
  if (typeof data !== "string") throw new Error("FEMA sent no picture");
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const image = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  const { width, height } = image;
  const canvas = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true })!;
  canvas.drawImage(image, 0, 0);
  image.close();
  return { width, height, rgba: canvas.getImageData(0, 0, width, height).data };
}

/** Squares asked for at one time. */
const AT_ONCE = 3;
let running = 0;
const waiting: (() => void)[] = [];

export async function nativeFloodZones(x: number, y: number, signal: AbortSignal): Promise<Uint8Array> {
  if (!Capacitor.isNativePlatform()) throw new Error("Flood zones need the app or the website");
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    signal.throwIfAborted();
    // Nobody waits for a square that was panned away: no further try for it.
    const wait = async (ms: number) => {
      await new Promise((done) => setTimeout(done, ms));
      signal.throwIfAborted();
    };
    const mask = await askFema({ z: MASK_ZOOM, x, y }, { pixels, json: (url) => get(url, "json"), wait, until: Date.now() + TRY_UNTIL_MS });
    return packZones(mask.zones);
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}
