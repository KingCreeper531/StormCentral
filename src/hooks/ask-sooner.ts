import type { QueryClient } from "@tanstack/react-query";
import { inEffect } from "@/lib/alerts";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { placeAlertsPath } from "@/lib/early";
import { alertsFeed } from "@/lib/feeds/alerts";
import { trueNow } from "@/lib/feeds/true-time";
import { isExample } from "@/lib/first-visit";
import type { StormEtaResponse } from "@/lib/storm-eta";
import { OLD_MS } from "@/lib/warnings-age";
import { useAppStore } from "@/store/app-store";
import { keepLocal, q4, qk, r2, STORM_WARNINGS, takeLocal } from "./queries";

/*
 * The page asks for the place's warnings once a minute. Where a storm may be near, a new one mustn't wait that long: under
 * a watch, with a storm's warning already on (its next message can say that it got worse, or that it's over) and with a
 * strong storm on its way by the radar, the place is asked for every 20 seconds. Everybody's is asked for once more 15
 * seconds after the first answer: somebody may have opened the page in the very minute a warning comes out.
 *
 * Only while the page is in sight, and only the weather service itself: our server is never asked for this. When the
 * service refuses, fails or is slow, the page is back to its minute for a while. Each answer starts that minute anew, so
 * the page's own question, which our server stands in for, comes a minute after the last answer from here.
 */

/** Never sooner than this after the last answer; up to a quarter later, or thousands of phones would ask in the same second. */
export const SOON_MS = 20_000;
export const FIRST_MS = 15_000;
const CHANCE = 0.25;
/** An answer that takes longer than this is from a service that has enough to do. */
export const SLOW_MS = 3_000;
/** Then nothing is asked for from here for so long. */
export const REST_MS = 5 * 60_000;
/** A list of storms on their way older than this says nothing of now. */
const STORMS_MS = 10 * 60_000;

/** A flood watch may be for a river that rises for days: only one for flash floods counts. */
const isStormWatch = (a: WeatherAlert) => /^(Tornado|Severe Thunderstorm|Flash Flood) Watch$/.test(a.event) || (a.event === "Flood Watch" && /flash flood/i.test(a.description));

/** Whether a new warning may come any minute, by what the page knows. */
export function stormNear(own: AlertsResponse, storms: { data?: Pick<StormEtaResponse, "storms" | "over">; dataUpdatedAt: number } | undefined, now: number): boolean {
  if (inEffect(own.alerts, now).some((a) => isStormWatch(a) || STORM_WARNINGS.some((event) => event === a.event))) return true;
  const { data, dataUpdatedAt = 0 } = storms ?? {};
  return !!data && Date.now() - dataUpdatedAt < STORMS_MS && (data.storms.length > 0 || !!data.over);
}

export function askSooner(client: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rest = 0;
  let asking = false;
  /** Where the second question was asked: once in some 25 km, or a drive would have one at every step. */
  const second = new Set<string>();

  const here = () => {
    const { location, hydrated } = useAppStore.getState();
    return hydrated && !isExample(location) ? location : null;
  };
  const inSight = () => document.visibilityState === "visible" && navigator.onLine;

  /** `back`: the page has just come into sight again. */
  const plan = (back = false) => {
    clearTimeout(timer);
    const loc = here();
    if (!loc || asking || !inSight()) return;
    const key = qk.localAlerts(loc);
    const state = client.getQueryState<AlertsResponse>(key);
    const own = state?.data;
    // Not where the weather service doesn't warn, nor when it doesn't answer: an old list, or the archive's. (The page's own
    // list is some seconds old where an older one came after it.)
    if (!own || state.status === "error" || own.covered === false || (own.old ?? 0) * 1000 >= OLD_MS || own.from) return;
    const place = `${q4(loc.lat)},${q4(loc.lon)}`;
    const near = stormNear(own, client.getQueryState<StormEtaResponse>(["stormEta", r2(loc.lat), r2(loc.lon)]), trueNow());
    const gap = !second.has(place) || back ? FIRST_MS : near ? SOON_MS : 0;
    if (!gap) return;
    const since = Date.now() - state.dataUpdatedAt;
    const wait = back ? Math.max(0, gap - since) : Math.max(0, gap * (1 + Math.random() * CHANCE) - since);
    timer = setTimeout(() => void ask(loc, place), Math.max(wait, rest - Date.now()));
  };

  const ask = async (loc: { lat: number; lon: number }, place: string) => {
    const key = qk.localAlerts(loc);
    if (!inSight()) return;
    // The page's own question is on its way: its answer plans the next.
    if (client.getQueryState(key)?.fetchStatus === "fetching") return;
    second.add(place);
    asking = true;
    const began = performance.now();
    try {
      const { searchParams } = new URL(`${placeAlertsPath(loc)}&now=1`, "https://localhost");
      const answer = (await alertsFeed.load(searchParams)) as AlertsResponse;
      if (performance.now() - began > SLOW_MS) rest = Date.now() + REST_MS;
      client.setQueryData(key, keepLocal(client, loc)(takeLocal(client, loc)(answer)));
    } catch {
      // Without a connection it's not the service that failed.
      if (navigator.onLine) rest = Date.now() + REST_MS;
    }
    asking = false;
    plan();
  };

  const seen = () => plan(true);
  const cache = client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || !/^(success|error)$/.test(e.action.type)) return;
    const [name, scope] = e.query.queryKey;
    if (name === "stormEta" || (name === "alerts" && scope === "local")) plan();
  });
  const place = useAppStore.subscribe((s, was) => (s.location !== was.location || s.hydrated !== was.hydrated) && plan());
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("online", seen);
  plan();
  return () => {
    clearTimeout(timer);
    cache();
    place();
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("online", seen);
  };
}
