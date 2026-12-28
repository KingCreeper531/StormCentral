/**
 * What the checks ask of whom while the page runs them, and while the desktop app's watcher does (native/desktop/watch.ts)
 * because its page is put away. One file, so that both ask the same and go by the same rules.
 */
import type { Forecast } from "../api/open-meteo";
import { getJson } from "../api/http";
import { fetchNowcast } from "../api/open-meteo-more";
import type { AlertsResponse } from "../api/types";
import type { CanadaLang } from "../canada-details";
import type { ActivityItem, FeedResponse } from "../community";
import { withDayChances } from "../day-chance";
import { trueNow } from "../feeds/true-time";
import type { WaterAlertsResponse } from "../feeds/water-alerts";
import { forecastCode } from "../forecast-code";
import type { StormEtaResponse } from "../storm-eta";
import { held } from "../until-there";
import { newest } from "../warnings-age";
import { placeAlerts } from "./canada-check";
import type { EngineIO } from "./engine";
import type { ExtrasIO } from "./extras";

/** Where the coasts are: 8 KB that only a good hour for fishing or flying asks for. */
const seaGrid = held(() => import("../sea-near"));

const pointOf = (lat: number, lon: number) => `lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
const pad = (n: number) => String(n).padStart(2, "0");
/** The forecast with its days as Daily has them now, also when it came without the code that works them out (lib/api/open-meteo). */
export const withDaysNow = <F extends Forecast>(f: F): F => withDayChances(f, null, trueNow());

export function checkAsks({ canadaLang }: { canadaLang: () => CanadaLang }) {
  /** Each place's list of warnings, and when it got here. */
  const lists = new Map<string, { data: AlertsResponse; dataUpdatedAt: number }>();

  /** A place's list, from whoever warns there. */
  async function askWarned(lat: number, lon: number): Promise<AlertsResponse> {
    const point = pointOf(lat, lon);
    const answer = await placeAlerts(point, { lat, lon }, canadaLang(), trueNow);
    // As on the page, never an older list than the one before: it would turn an emergency back into a warning.
    const now = Date.now();
    const data = newest(answer, lists.get(point), now);
    lists.set(point, { data, dataUpdatedAt: now });
    return data;
  }
  /** When a place's list last changed, by the time of whoever warns there: words from before a notification don't take its place. */
  const changedAt = ({ lat, lon }: { lat: number; lon: number }) => Date.parse(lists.get(pointOf(lat, lon))?.data.listChanged ?? "");
  /** The same to take one down by. The national list standing in lacks what has no outline, Canada's can be cut short, and a message that can't be read may be the one looked for: by those, no notification is taken down. */
  function listAt({ lat, lon }: { lat: number; lon: number }): number {
    const list = lists.get(pointOf(lat, lon))?.data;
    return list && !list.partial && !list.unread ? changedAt({ lat, lon }) : NaN;
  }

  const engine = {
    // Through our own /api route: cached server-side, and in the Android bundle served in-process.
    fetchAlerts: async (lat, lon) => (await askWarned(lat, lon)).alerts,
    fetchWarned: askWarned,
    fetchAtSea: (lat, lon) => getJson<WaterAlertsResponse>(`/api/water-alerts?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, { timeoutMs: 25_000 }),
    nearSea: async (p) => (await seaGrid()).seaNear(p),
    // As the page loads it, so a briefing says the same high as the page.
    // With the page's own code for it: in this file it came over the line a second time.
    fetchForecast: async (lat, lon) => withDaysNow(await (await forecastCode()).loadForecast(lat, lon, "auto", "")),
    fetchAir: async (lat, lon) => (await forecastCode()).fetchAirQuality(lat, lon),
  } satisfies Partial<EngineIO>;

  const extras = {
    localClock: () => {
      const d = new Date(trueNow());
      return { minutes: d.getHours() * 60 + d.getMinutes(), day: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
    },
    fetchLightningKm: async (lat, lon, radiusKm) =>
      (await getJson<{ nearestKm: number | null }>(`/api/lightning?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}&radiusKm=${Math.round(radiusKm)}`)).nearestKm,
    fetchNearbyReports: async (lat, lon, radiusKm) =>
      (await getJson<FeedResponse>(`/api/posts?sort=nearby&lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}&radiusKm=${Math.round(radiusKm)}`)).posts,
    fetchNowcast: (lat, lon) => fetchNowcast(lat, lon),
    fetchIncomingStorms: async (lat, lon) => (await getJson<StormEtaResponse>(`/api/storm-eta?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`)).storms,
    fetchActivity: async (since) => (await getJson<{ items: ActivityItem[] }>(`/api/activity?since=${Math.round(since)}`)).items,
  } satisfies Partial<ExtrasIO>;

  return { engine, extras, changedAt, listAt };
}
