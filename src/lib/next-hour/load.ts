import { getJson, HttpError, withTimeout } from "../api/http";
import { gunzipIfNeeded } from "../pro/nexrad/gzip";
import { GRID, readCells, readNextHourList, type NextHourList, type NextHourMap } from "./next-hour";

const LIST_URL = "/api/next-hour";

/** The newest one's time and file, or null where the server makes none. */
export async function loadList(signal: AbortSignal): Promise<NextHourList | null> {
  try {
    return readNextHourList(await getJson(LIST_URL, { signal }));
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return null;
    throw err;
  }
}

export async function loadMap({ file, time }: NextHourList, signal: AbortSignal): Promise<NextHourMap> {
  const res = await fetch(`${LIST_URL}/${file}`, { signal: withTimeout(signal, 30_000) });
  if (!res.ok) throw new HttpError(`HTTP ${res.status}`, res.status, file);
  return { time, cells: readCells(await gunzipIfNeeded(new Uint8Array(await res.arrayBuffer()), GRID.cols * GRID.rows)) };
}
