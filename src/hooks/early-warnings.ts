import type { QueryClient } from "@tanstack/react-query";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { distanceToEdgeKm, ON_LINE_KM, outlineHolds, type LatLon } from "@/lib/geo";
import { isOver } from "@/lib/warning-advice";
import { askLocalAlerts, qk } from "./queries";

/*
 * Our server's own copy of the country's storm-based warnings, which it always has ready, while the weather service is
 * slow to answer for the place. (The country's list that the pages ask for comes from the weather service too, and is
 * slow in the same moments.) It can only add a warning: that it has none for the place says nothing, and an old one, or
 * the archive's, isn't used at all.
 *
 * Once the place's own answer is here, the newer list decides, by when each says it last changed. A warning issued since
 * that answer stays, and the place is asked for again at once. Exactly on a warning's line the weather service may count
 * the place out: there the warning stays for as long as the newest list of the country has it.
 */

/** Those of the country's list that hold the place and that its own answer doesn't speak against. */
export function keptEarly(list: AlertsResponse, own: AlertsResponse | undefined, place: LatLon): { alerts: WeatherAlert[]; newer: boolean } {
  // (An answer without a time, as for a place the weather service doesn't cover, speaks against nothing.)
  const newer = !(Date.parse(own?.listChanged ?? "") >= Date.parse(list.listChanged ?? ""));
  const known = new Set(own?.alerts.flatMap((a) => [a.id, ...(a.references ?? [])]));
  const alerts = list.alerts.filter((a) => outlineHolds(a.geometry, place) && !isOver(a) && !known.has(a.id) && (newer || distanceToEdgeKm(a.geometry!, place) <= ON_LINE_KM));
  return { alerts: alerts.map((a) => ({ ...a, early: true })), newer };
}

/** The weather service gives the same answer for 5 seconds. */
const AGAIN_MS = 5_000;
/** After so many answers from before the warning, the next is waited for as usual. */
const TRIES = 4;

const askCountry = async (): Promise<AlertsResponse | null> => {
  try {
    const list: AlertsResponse = await (await fetch("/api/alerts?scope=national", { signal: AbortSignal.timeout(15_000) })).json();
    return list.alerts && !list.old && !list.from ? list : null;
  } catch {
    return null;
  }
};

/** The warnings to show now. From then on it keeps what the page has of them right, until the page has forgotten the place. */
export async function earlyWarnings(client: QueryClient, place: LatLon): Promise<WeatherAlert[]> {
  const key = ["early", place.lat, place.lon];
  const ownKey = qk.localAlerts(place);
  const [hash, ownHash] = [key, ownKey].map((k) => JSON.stringify(k));
  let list = await askCountry();
  let tries = 0;
  let asking = false;

  const look = () => (list ? keptEarly(list, client.getQueryData(ownKey), place) : { alerts: [], newer: false });
  const show = () => client.setQueryData(key, look().alerts);
  const askPlace = () => {
    const take = (data: AlertsResponse) => void client.setQueryData(ownKey, data);
    if (client.getQueryData(key)) askLocalAlerts(client, place, { anew: true, late: take }).then(take, () => {}); // the page asks again
  };
  /** The place has an answer, or none could be had. */
  const answered = async () => {
    const { alerts, newer } = look();
    show();
    if (!alerts.length || !newer) tries = 0;
    else if (client.getQueryData(ownKey) && tries < TRIES) setTimeout(askPlace, tries++ ? AGAIN_MS : 0);
    if (asking || (!alerts.length && client.getQueryState(ownKey)?.status !== "error")) return;
    asking = true;
    list = (await askCountry()) ?? list;
    asking = false;
    if (client.getQueryData(key)) show();
  };
  const stop = client.getQueryCache().subscribe((event) => {
    if (event.type === "removed" && event.query.queryHash === hash) stop();
    if (event.type === "updated" && event.query.queryHash === ownHash && /^(success|error)$/.test(event.action.type)) void answered();
  });
  // An answer that came in the meantime.
  if (client.getQueryData(ownKey)) setTimeout(answered);
  return look().alerts;
}
