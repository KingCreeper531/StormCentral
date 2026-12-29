import type { QueryClient } from "@tanstack/react-query";
import { inEffect } from "@/lib/alerts";
import { HttpError } from "@/lib/api/http-error";
import type { AlertsResponse, WeatherAlert } from "@/lib/api/types";
import { placeAlertsPath } from "@/lib/early";
import { alertsFeed } from "@/lib/feeds/alerts";
import { trueNow } from "@/lib/feeds/true-time";
import { isExample } from "@/lib/first-visit";
import type { LatLon } from "@/lib/geo";
import type { StormEtaResponse } from "@/lib/storm-eta";
import { keepWarnings, keptAlerts, keptKey } from "@/lib/kept-warnings";
import { knownAt, OLD_MS } from "@/lib/warnings-age";
import { useAppStore } from "@/store/app-store";
import { askLocalAlerts, hasAnswered, knownAlerts, putLocal, q4, qk, r2, STORM_WARNINGS, takeLocal } from "./queries";

/*
 * The page asks for the place's warnings once a minute. Where a storm may be near, a new one mustn't wait that long: under
 * a watch, with a storm's warning already on (its next message can say that it got worse, or that it's over) and with a
 * strong storm on its way by the radar, the place is asked for every 20 seconds. Everybody's is asked for once more 15
 * seconds after the first answer: somebody may have opened the page in the very minute a warning comes out.
 *
 * Only while the page is in sight, and only the weather service itself: our server is never asked for the quicker ones. When the
 * service refuses, fails or is slow, the page is back to its minute for a while; a moment without a signal costs less.
 * Each answer from here starts that minute anew, so the question that would have come in it is asked from here too, as
 * the page asks it: nobody waits longer.
 */

/** Never sooner than this after the last answer; up to a quarter later, or thousands of phones would ask in the same second. */
export const SOON_MS = 20_000;
export const FIRST_MS = 15_000;
const CHANCE = 0.25;
/** An answer that takes longer than this is from a service that has enough to do. */
export const SLOW_MS = 3_000;
/** After it refused or failed nothing is asked for sooner for so long; after a slow answer, which may be the line's doing, for less. */
export const REST_MS = 5 * 60_000;
export const SLOW_REST_MS = 2 * 60_000;
/** After no answer at all, which may be a road without a signal; when the next one gets none either, for as long as after a refusal, from the first on. */
const UNHEARD_REST_MS = 60_000;
/** The page's own rhythm (modes/registry: localAlerts). */
const MINUTE_MS = 60_000;
/** A list of storms on their way older than this says nothing of now. */
const STORMS_MS = 10 * 60_000;

/** A flood watch may be for a river that rises for days: only one for flash floods counts. */
const isStormWatch = (a: WeatherAlert) => /^(Tornado|Severe Thunderstorm|Flash Flood) Watch$/.test(a.event) || (a.event === "Flood Watch" && /flash flood/i.test(a.description));

const spot = (p: LatLon) => `${q4(p.lat)},${q4(p.lon)}`;

/** Whether a new warning may come any minute, by what the page knows. */
export function stormNear(own: AlertsResponse, storms: { data?: Pick<StormEtaResponse, "storms" | "over">; dataUpdatedAt: number } | undefined, now: number): boolean {
  if (inEffect(own.alerts, now).some((a) => isStormWatch(a) || STORM_WARNINGS.some((event) => event === a.event))) return true;
  const { data, dataUpdatedAt = 0 } = storms ?? {};
  return !!data && Date.now() - dataUpdatedAt < STORMS_MS && (data.storms.length > 0 || !!data.over);
}

const idsOf = (alerts: readonly WeatherAlert[]) => `${alerts.map((a) => a.id).sort()}`;

/**
 * The device keeps what the page knows of the open place. Back at one that has an answer, it does so at once, with the age
 * of that answer: without a signal no other comes. And another place's newer list may have a warning that holds this one
 * too, or say that one is over.
 */
function keepShown(client: QueryClient, loc: LatLon) {
  const key = qk.localAlerts(loc);
  const own = client.getQueryState<AlertsResponse>(key);
  // Opened without a signal, the page has only the part of another place's list that holds here: the whole one stays, until an answer takes its place.
  if (!own?.data || (own.data.elsewhere && !hasAnswered(client))) return;
  const { here } = knownAlerts(client, loc);
  if (keptKey === `${key}` && idsOf(keptAlerts) === idsOf(here)) return;
  // As new as the newest of them: a list from before that one mustn't take it away.
  const { listChanged } = own.data;
  const changed = listChanged && here.reduce((last, { sent }) => (Date.parse(sent) > Date.parse(last) ? sent : last), listChanged);
  // A list from after now, by a clock put right since, would never be read again.
  keepWarnings(key, Math.min(knownAt(own), Date.now()), { ...own.data, alerts: here, ...(changed && { listChanged: changed }) });
}

export function askSooner(client: QueryClient): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Until then (performance.now(), which no clock that is set moves) nothing is asked for sooner. */
  let rest = 0;
  /** How many in a row got no answer at all, when that's why it rests. */
  let unheard = 0;
  /** When the first of them failed. */
  let firstUnheard = 0;
  /** When a quicker one was sent last. */
  let sent = -Infinity;
  let asking = false;
  /** When the page's own question was answered last. */
  let minute = 0;
  /** When its next one would be, had no answer from here started its minute anew. */
  let owed: number | null = null;
  /** Where the second question was asked: once in some 25 km, or a drive would have one at every step. */
  const second = new Set<string>();

  const here = () => {
    const { location, hydrated } = useAppStore.getState();
    return hydrated && !isExample(location) ? location : null;
  };
  /**
   * It was the line, not the service: that needs no rest. Still not sooner than the next would be: a page can't read a
   * refusal at the service's outer edge either, and a device may say every other second that it's back.
   */
  const lineWas = () => {
    if (unheard) rest = Math.min(rest, sent + SOON_MS);
    unheard = 0;
  };
  const inSight = () => document.visibilityState === "visible" && navigator.onLine;

  /** How long until this place may be asked for sooner than each minute; null when it isn't. `back`: the page has just come into sight again. */
  const quickIn = (loc: LatLon, state: { data?: AlertsResponse; status: string }, since: number, back: boolean): number | null => {
    const own = state.data;
    // Not where the weather service doesn't warn, nor when it doesn't answer: an old list, or the archive's. (The page's own
    // list is some seconds old where an older one came after it.)
    if (!own || state.status === "error" || own.covered === false || (own.old ?? 0) * 1000 >= OLD_MS || own.from) return null;
    const near = stormNear(own, client.getQueryState<StormEtaResponse>(["stormEta", r2(loc.lat), r2(loc.lon)]), trueNow());
    const gap = !second.has(spot(loc)) || back ? FIRST_MS : near ? SOON_MS : 0;
    return gap ? Math.max(0, (back ? gap : gap * (1 + Math.random() * CHANCE)) - since, rest - performance.now()) : null;
  };

  const plan = (back = false) => {
    clearTimeout(timer);
    const loc = here();
    if (!loc || asking || !inSight()) return;
    const state = client.getQueryState<AlertsResponse>(qk.localAlerts(loc));
    if (!state?.data) return;
    const now = Date.now();
    const since = Math.max(0, now - state.dataUpdatedAt);
    const quick = quickIn(loc, state, since, back);
    // Not beside the quicker ones, which come more often than that.
    const usual = owed === null || (quick !== null && quick <= SOON_MS * (1 + CHANCE)) ? null : Math.min(MINUTE_MS, Math.max(FIRST_MS - since, owed - now, 0));
    if (quick === null && usual === null) return;
    timer = setTimeout(() => void ask(loc, usual !== null && usual <= (quick ?? Infinity)), Math.min(quick ?? Infinity, usual ?? Infinity));
  };

  /** `usual`: in the place of the page's own question, and so as that one asks: our server stands in, also while the quicker ones rest. */
  const ask = async (loc: LatLon, usual: boolean) => {
    const key = qk.localAlerts(loc);
    if (!inSight()) return;
    // The page's own question is on its way: its answer plans the next.
    if (client.getQueryState(key)?.fetchStatus === "fetching") return;
    if (usual) owed = null;
    else second.add(spot(loc));
    asking = true;
    const began = performance.now();
    if (!usual) sent = began;
    const put = putLocal(client, loc);
    try {
      if (usual) {
        put(await askLocalAlerts(client, loc, { anew: true, late: put }));
        minute = Date.now();
        owed = null;
      } else {
        const { searchParams } = new URL(`${placeAlertsPath(loc)}&now=1`, "https://localhost");
        const answer = (await alertsFeed.load(searchParams)) as AlertsResponse;
        unheard = 0;
        if (performance.now() - began > SLOW_MS) rest = performance.now() + SLOW_REST_MS;
        put(takeLocal(client, loc)(answer));
      }
    } catch (err) {
      const heard = err instanceof HttpError;
      // Where our server can't be reached either, or without a connection, it's not the service that failed.
      if (usual) {
        if (!heard) lineWas();
      } else if (navigator.onLine) {
        unheard = heard ? 0 : unheard + 1;
        const failed = performance.now();
        if (unheard === 1) firstUnheard = failed;
        rest = unheard === 1 ? failed + UNHEARD_REST_MS : (unheard === 2 ? firstUnheard : failed) + REST_MS;
      }
    }
    asking = false;
    plan();
  };

  const seen = () => plan(true);
  const online = () => {
    lineWas();
    seen();
  };
  const cache = client.getQueryCache().subscribe((e) => {
    if (e.type !== "updated" || !/^(success|error)$/.test(e.action.type)) return;
    const [name, scope] = e.query.queryKey;
    const loc = here();
    if (loc && e.action.type === "success" && e.query.queryHash === JSON.stringify(qk.localAlerts(loc))) {
      // Put there, it starts the page's minute anew just the same: nobody is to wait longer for that.
      if (e.action.manual) owed ??= minute + MINUTE_MS > Date.now() ? minute + MINUTE_MS : null;
      else [minute, owed] = [Date.now(), null];
    }
    // Once the answer itself is noted; also another place's.
    if (loc && e.action.type === "success" && name === "alerts" && scope === "local") queueMicrotask(() => here() === loc && keepShown(client, loc));
    if (name === "alerts" && scope === "local" && e.action.type === "error" && !(e.action.error instanceof HttpError)) lineWas();
    if (name === "stormEta" || (name === "alerts" && scope === "local")) plan();
  });
  const place = useAppStore.subscribe((s, was) => {
    if (s.location === was.location && s.hydrated === was.hydrated) return;
    [minute, owed] = [0, null];
    const loc = here();
    if (loc && s.location !== was.location) keepShown(client, loc);
    plan();
  });
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("online", online);
  const loc = here();
  if (loc) minute = client.getQueryState(qk.localAlerts(loc))?.dataUpdatedAt ?? 0;
  plan();
  return () => {
    clearTimeout(timer);
    cache();
    place();
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("online", online);
  };
}
