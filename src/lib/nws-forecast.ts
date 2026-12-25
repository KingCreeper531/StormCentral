/**
 * The National Weather Service's own forecast (api.weather.gov), in the shape
 * every page reads (api/open-meteo `Forecast`): what the app shows when
 * Open-Meteo doesn't answer. US places only, about seven days. The browser
 * asks for it directly (the service allows it), so it costs our server nothing.
 * Reading its answer is lib/nws-grid, whose code comes with the first question: most visits never need it.
 */
import type { Forecast } from "./api/open-meteo";
import { getJson as fetchJson, HttpError } from "./api/http";
import type { NwsPoint } from "./nws-point";

const NWS = "https://api.weather.gov";
const DAY = 86_400;

type GetJson = (url: string, opts: { signal?: AbortSignal; timeoutMs?: number }) => Promise<unknown>;

/** The service redirects "39.7000": coordinates go without trailing zeros. */
const coord = (v: number) => String(Number(v.toFixed(2)));

/** Asks for a place's grid square itself: the background runner's way, which keeps nothing between runs. */
const askPoint = (getJson: GetJson) => async (lat: number, lon: number) =>
  ((await getJson(`${NWS}/points/${coord(lat)},${coord(lon)}`, { timeoutMs: 12_000 })) as { properties?: NwsPoint }).properties ?? {};

/**
 * The NWS forecast for a US place. Rejects outside the US (404), and when it has no temperatures for the next hours.
 * `point`: where the grid square comes from (the page has it kept, lib/nws-point).
 */
export async function fetchNwsForecast(
  lat: number,
  lon: number,
  signal?: AbortSignal,
  { getJson = fetchJson, point = askPoint(getJson) }: { getJson?: GetJson; point?: (lat: number, lon: number) => Promise<NwsPoint> } = {},
): Promise<Forecast> {
  const { forecastGridData, timeZone } = await point(lat, lon);
  if (!forecastGridData?.startsWith(`${NWS}/`) || !timeZone) throw new HttpError("No NWS forecast for this location", 404);
  const [{ parseNwsGrid }, grid] = await Promise.all([import("./nws-grid"), getJson(forecastGridData, { signal, timeoutMs: 15_000 })]);
  const f = parseNwsGrid(grid, { lat, lon, timezone: timeZone });
  const now = f.fetchedAt / 1000;
  if (f.hourly.time.filter((t, i) => t >= now && t < now + DAY && f.hourly.temp[i] != null).length < 12) throw new HttpError("The NWS forecast is empty", 502);
  return f;
}
