import type { BdcPlace } from "../place-name";
import { getJson, isTimeout, qs } from "./http";

/** Our own place search and names. Only who searches or shares a position needs them. */
export const ours = () => import("../place-search/client");

/**
 * The name of a position, e.g. "Norman, OK" or "3 mi N of Norman, OK". From our own outlines, without telling anybody
 * where it is; only when those can't be had, from BigDataCloud's free client endpoint, which is told it to about a
 * kilometre. Fails when our server is only slow: then nobody else is asked. `forReader`: with distances in their unit and
 * language.
 */
export async function reverseGeocode(lat: number, lon: number, signal?: AbortSignal, forReader = false): Promise<string> {
  const own = await ours().then((o) => o.ownName({ lat, lon }, forReader)).catch((err) => {
    if (isTimeout(err)) throw err;
    return null;
  });
  signal?.throwIfAborted();
  if (own) return own;
  const r = await getJson<BdcPlace>(`https://api.bigdatacloud.net/data/reverse-geocode-client?${qs({ latitude: lat.toFixed(2), longitude: lon.toFixed(2), localityLanguage: "en" })}`, {
    signal,
    timeoutMs: 8000,
  });
  return (await import("../place-name")).placeLabel(r);
}
