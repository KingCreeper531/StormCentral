import type { QueryClient } from "@tanstack/react-query";
import { knownAlerts, qk } from "@/hooks/queries";
import { useAppStore } from "@/store/app-store";
import { hasUnsaved } from "@/store/take-settings";
import { alertCategory, inEffect } from "./alerts";
import type { AlertsResponse } from "./api/types";
import { trueNow } from "./feeds/true-time";
import { onOld } from "./old-page";
import { putView } from "./put-view";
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
/** An old page looks this often, and nobody has touched it for that long. */
const LOOK_MS = 15_000;
const UNTOUCHED_MS = 30_000;

/** The version of our own server is a commit's name; a backup copy elsewhere and the installed apps' own server have none like it. */
const COMMIT = /^[0-9a-f]{40}$/;
/** What's on air, and a window that belongs to another one. */
const NEVER = /^\/(broadcast|pro-window)(\/|$)/;
const BUSY = "[role=dialog],[aria-modal=true],dialog[open],[contenteditable=true],video,audio,iframe";
/** What somebody may have written or picked. A number, a colour or a list always has some value: those only count while they're in use. */
const WRITTEN = "textarea,input:is(:not([type]),[type=text],[type=search],[type=email],[type=password],[type=url],[type=tel],[type=date],[type=datetime-local],[type=file])";

async function serversVersion(): Promise<string | null> {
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

/** Whether the weather service has just said that no warning is out for the place. Not known yet counts as one. */
function nothingOut(client: QueryClient, since: number): boolean {
  const { location: place } = useAppStore.getState();
  const own = client.getQueryState<AlertsResponse>(qk.localAlerts(place));
  if (!own?.data || own.dataUpdatedAt < since - 60_000) return false;
  return !inEffect(knownAlerts(client, place, own).here, trueNow()).some((a) => alertCategory(a.event) === "warning");
}

const until = async (ready: () => boolean, stop: () => boolean) => {
  while (!ready() && !stop()) await new Promise((r) => setTimeout(r, 50));
  return ready();
};

/** Watches for a return to the page. What it gives back ends that. */
export function watchForNewer(client: QueryClient, own: string | undefined = process.env.NEXT_DEPLOYMENT_ID, load = () => location.reload()): () => void {
  if (!own || !COMMIT.test(own)) return () => {};
  let left: number | null = document.hidden ? Date.now() : null;
  let touched = false;
  let ready: string | null = null;
  let last = Date.now();
  let trying = false;
  const touch = () => {
    touched = true;
    last = Date.now();
  };
  forgetTried(own);

  async function back(away: number) {
    if (away < AWAY_MS) return;
    const came = performance.now();
    await renew(() => document.hidden || performance.now() - came > SOON_MS);
  }

  async function renew(tooLate: () => boolean) {
    if (NEVER.test(location.pathname) || hasUnsaved()) return;
    const since = Date.now();
    touched = false;
    const late = () => touched || tooLate();
    const version = await serversVersion();
    if (!version || version === own || sessionStorage.getItem(TRIED) === version) return;
    if (ready !== version && !(await getReady(version))) return;
    ready = version;
    if (!(await until(() => nothingOut(client, since), late)) || late() || client.isMutating() || hasUnsaved() || inUse() || !putView()) return;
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
    if (trying || Date.now() - last < UNTOUCHED_MS) return;
    trying = true;
    const began = performance.now();
    // The warnings are asked for once a minute at least.
    await renew(() => performance.now() - began > 90_000).catch(() => {});
    trying = false;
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
  const touches = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  document.addEventListener("visibilitychange", seen);
  for (const type of touches) window.addEventListener(type, touch, { capture: true, passive: true });
  return () => {
    off();
    clearInterval(looks);
    document.removeEventListener("visibilitychange", seen);
    for (const type of touches) window.removeEventListener(type, touch, { capture: true });
  };
}
