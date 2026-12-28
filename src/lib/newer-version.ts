import type { QueryClient } from "@tanstack/react-query";
import { knownAlerts, qk } from "@/hooks/queries";
import { useAppStore } from "@/store/app-store";
import { hasUnsaved } from "@/store/take-settings";
import { alertCategory, inEffect, isOrder } from "./alerts";
import type { AlertsResponse, WeatherAlert } from "./api/types";
import { trueNow } from "./feeds/true-time";
import { page } from "./old-page";
import { putView } from "./put-view";
import { slabLevel } from "./warning-advice";
import { forgetTried, TRIED, VERSION_PARAM } from "./version-param";

/**
 * A page that's left open stays the version it was opened in, for days: an urgent fix of the warnings never reached it.
 * So whoever comes back after a while gets the newest one: the page asks our server which that is, gets its files, and
 * loads itself again before anybody has begun to read. Never otherwise: not while it's looked at, not in the middle of
 * something, not under a warning, not with a place or setting that storage had no room for (the page would come back
 * about the last one saved), and not when our server doesn't answer. If it takes too long, it's for the next return.
 *
 * One whose files are gone (lib/old-page) can't wait for a return: it does the same once nobody has touched it for a while.
 */
const AWAY_MS = 5 * 60_000;
/** Later than this after coming back, the page is being read. */
const SOON_MS = 2_500;
/** Our server gets this long to say its version, and the new page to come. */
const ASK_MS = 2_000;
const PAGE_MS = 10_000;
/** An old page looks this often whether nobody has touched it for that long. Somebody may be reading, or listening to a screen reader, which can't be told. */
const LOOK_MS = 15_000;
const UNTOUCHED_MS = 3 * 60_000;
/** Out of sight, or where the page can't say that a red warning is on. */
const SOONER_MS = 30_000;
/** A try that came to nothing (a warning is on, the new files aren't all there) is followed by a longer wait each time: it may go on for days, in many pages at once. */
const NEXT_MS = [30_000, 60_000, 120_000, 300_000];

/** The version of our own server is a commit's name; a backup copy elsewhere and the installed apps' own server have none like it. */
const COMMIT = /^[0-9a-f]{40}$/;
/** What's on air, and a window that belongs to another one. */
const NEVER = /^\/(broadcast|pro-window)(\/|$)/;
const BUSY = "[role=dialog],[aria-modal=true],dialog[open],[contenteditable=true],video,audio,iframe";
/** What somebody may have written or picked. A number, a colour or a list always has some value: those only count while they're in use. */
const WRITTEN = "textarea,input:is(:not([type]),[type=text],[type=search],[type=email],[type=password],[type=url],[type=tel],[type=date],[type=datetime-local],[type=file])";

export const OWN = process.env.NEXT_DEPLOYMENT_ID;

/** Null when it has none, or doesn't say. */
export async function serversVersion(): Promise<string | null> {
  const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(ASK_MS) });
  if (!res.ok) return null;
  const { host, version } = (await res.json()) as { host?: string; version?: string };
  return host === "server" && version && COMMIT.test(version) ? version : null;
}

/** Past Cloudflare's copy of the page, which can be an hour old: that is kept for each address. */
const newAddress = (version: string) => `${VERSION_PARAM}=${version}`;

/** Whether the new page can really be had, with all of its files on the device (the service worker keeps them). */
async function getReady(version: string): Promise<boolean> {
  const signal = AbortSignal.timeout(PAGE_MS);
  const res = await fetch(`/?${newAddress(version)}`, { cache: "no-store", signal });
  const html = res.ok ? await res.text() : "";
  if (!html.includes(`data-dpl-id="${version}"`)) return false;
  const files = new Set(html.match(/\/_next\/static\/[\w\-./~]+\.(?:js|css)(?:\?dpl=[\w-]+)?/g));
  const got = await Promise.all([...files].map((f) => fetch(f, { signal }).then((r) => r.ok && r.blob().then(() => true))));
  return got.every(Boolean);
}

/** In the middle of something: a dialog, a video, a form somebody has begun. */
function inUse(): boolean {
  if (useAppStore.getState().mode === "professional" && location.pathname === "/") return true;
  if (document.querySelector(BUSY) || document.activeElement?.matches("textarea,select,input:not([type=checkbox],[type=radio],[type=range])")) return true;
  return [...document.querySelectorAll<HTMLInputElement>(WRITTEN)].some((el) => !!el.value.trim());
}

const anyWarning = (a: WeatherAlert) => alertCategory(a.event) === "warning";
/** Not those that run for days, such as heat or a river's flood: an old page can't wait for their end. */
const pressing = (a: WeatherAlert) => slabLevel(a) !== null || isOrder(a.event);

/** Whether the weather service has just said that no warning is out for the place. Not known yet counts as one, and so does a list with a part missing: what the page still knows from before would be gone. The page itself knows more: another country's list, and a tornado's right beside the place. */
function nothingOut(client: QueryClient, since: number, counts: (a: WeatherAlert) => boolean): boolean {
  const { location: place } = useAppStore.getState();
  const own = client.getQueryState<AlertsResponse>(qk.localAlerts(place));
  if (page.warned === true || !own?.data || own.data.partial || own.dataUpdatedAt < since - 60_000) return false;
  return !inEffect(knownAlerts(client, place, own).here, trueNow()).some(counts);
}

const until = async (ready: () => boolean, stop: () => boolean) => {
  while (!ready() && !stop()) await new Promise((r) => setTimeout(r, 50));
  return ready();
};

/** Calls `f` once the page is an old one: looked at now and then, as nothing here is urgent. Returns how to stop. */
function onOld(f: () => void): () => void {
  const look = () => {
    if (!page.old) return;
    clearInterval(timer);
    f();
  };
  const timer = setInterval(look, LOOK_MS);
  look();
  return () => clearInterval(timer);
}

/** The page tries to load itself again first, while nobody touches it. */
const SAID_AFTER_MS = 4 * 60_000;

/**
 * Calls `say` for an old page that's still there after some minutes, or soon where it can't say that a red warning is on. Only once our server names another version: a file
 * can be missing in the newest too, and there loading the page again helps nobody. Returns how to stop.
 */
export function whenStillOld(say: () => void, own: string | undefined = OWN): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let due = 0;
  const ask = async () => {
    if (performance.now() < due && !page.cannotWarn) return;
    due = performance.now() + SAID_AFTER_MS;
    const version = await serversVersion().catch(() => null);
    if (!version || version === own) return;
    clearInterval(timer);
    say();
  };
  const off = onOld(() => {
    due = performance.now() + SAID_AFTER_MS;
    if (own) timer = setInterval(() => void ask(), SOONER_MS);
  });
  return () => {
    clearInterval(timer);
    off();
  };
}

/** Watches for a return to the page. What it gives back ends that. */
export function watchForNewer(client: QueryClient, own: string | undefined = OWN, load = () => location.reload()): () => void {
  if (!own || !COMMIT.test(own)) return () => {};
  let left: number | null = document.hidden ? Date.now() : null;
  let touched = false;
  let ready: string | null = null;
  let last = performance.now();
  let trying = false;
  let tries = 0;
  let next = 0;
  const touch = () => {
    touched = true;
    last = performance.now();
  };
  forgetTried(own);

  async function back(away: number) {
    if (away < AWAY_MS) return;
    const came = performance.now();
    await renew(() => document.hidden || performance.now() - came > SOON_MS, (since) => nothingOut(client, since, anyWarning));
  }

  async function renew(tooLate: () => boolean, calm: (since: number) => boolean) {
    if (NEVER.test(location.pathname) || hasUnsaved()) return;
    const since = Date.now();
    touched = false;
    const late = () => touched || tooLate();
    const version = await serversVersion();
    if (!version || version === own || sessionStorage.getItem(TRIED) === version) return;
    if (ready !== version && !(await getReady(version))) return;
    ready = version;
    if (!(await until(() => calm(since), late)) || late() || client.isMutating() || hasUnsaved() || inUse() || !putView()) return;
    // A device that can't note it down might do it again and again.
    sessionStorage.setItem(TRIED, version);
    if (sessionStorage.getItem(TRIED) !== version) return;
    const query = new URLSearchParams(location.search);
    query.set(VERSION_PARAM, version);
    history.replaceState(history.state, "", `${location.pathname}?${query}${location.hash}`);
    load();
  }

  let looks: ReturnType<typeof setInterval> | undefined;
  const look = async () => {
    const began = performance.now();
    if (trying || began < next || began - last < (document.hidden || page.cannotWarn ? SOONER_MS : UNTOUCHED_MS)) return;
    trying = true;
    // The warnings are asked for once a minute at least.
    await renew(() => last > began || performance.now() - began > 90_000, (since) => page.cannotWarn || (!page.warned && nothingOut(client, since, pressing))).catch(() => {});
    trying = false;
    next = performance.now() + NEXT_MS[Math.min(tries++, NEXT_MS.length - 1)]! * (0.75 + Math.random() * 0.5);
  };
  const off = onOld(() => (looks ??= setInterval(() => void look(), LOOK_MS)));

  const seen = () => {
    if (document.hidden) left ??= Date.now();
    else if (left !== null) {
      const away = Date.now() - left;
      left = null;
      back(away).catch(() => {}); // our server doesn't answer, or nothing can be noted down: another time
    }
  };
  // What moves without a finger or a key: a screen reader's own steps, a page that's scrolled by its bar.
  const moved = () => void (last = performance.now());
  const moves = ["focusin", "selectionchange", "scroll"] as const;
  const touches = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  document.addEventListener("visibilitychange", seen);
  for (const type of touches) window.addEventListener(type, touch, { capture: true, passive: true });
  for (const type of moves) document.addEventListener(type, moved, { capture: true, passive: true });
  return () => {
    off();
    clearInterval(looks);
    document.removeEventListener("visibilitychange", seen);
    for (const type of touches) window.removeEventListener(type, touch, { capture: true });
    for (const type of moves) document.removeEventListener(type, moved, { capture: true });
  };
}
