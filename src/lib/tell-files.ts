import { iconName, iconUrl } from "./weather/wmo";

/** The files of every icon a forecast can show, by the numbers its weather goes by (0 to 99). "thunderstorms" is the one without a sun, under a warning (daily/sky-icon). */
export const forecastIcons = (): string[] =>
  [...new Set(["wind", "thunderstorms", ...Array.from({ length: 100 }, (_, code) => [iconName(code, true), iconName(code, false)]).flat()])].map((name) => iconUrl(name));

/** On a weak line the page's own files and the warnings come first. */
const ICONS_MS = 25_000;
/** So long after the last file of the app: should the browser not have kept one itself, getting it again mustn't compete with a warning. */
const QUIET_MS = 3_000;

/**
 * On a first visit the app's files come past the service worker, which isn't there yet. It's told which ones the page has
 * loaded and keeps them, so that the app opens without our server from the next visit on (public/sw.js). Also those that
 * finish later: the map's code is the largest file, was asked for before the worker was there, and takes half a minute on
 * a weak line. Without it the kept app had warnings, but no radar.
 * Then the icon of every weather, on later visits too: without a connection tomorrow's rain would have none if only the
 * sun had been shown until then. What's kept already isn't loaded again.
 */
export async function tellFiles(first: boolean): Promise<void> {
  const { active } = await navigator.serviceWorker.ready;
  const keep = (urls: string[]) => active?.postMessage({ keep: urls });
  if (first) {
    keep(performance.getEntriesByType("resource").map((e) => e.name));
    // Not what the worker has seen itself: that is kept already.
    const late = (list: PerformanceEntry[]) => list.filter((e) => /\/_next\/static\//.test(e.name) && !(e as PerformanceResourceTiming).workerStart).map((e) => e.name);
    const urls: string[] = [];
    let quiet: ReturnType<typeof setTimeout> | undefined;
    new PerformanceObserver((list) => {
      const more = late(list.getEntries());
      if (!more.length) return;
      urls.push(...more);
      clearTimeout(quiet);
      quiet = setTimeout(() => keep(urls.splice(0)), QUIET_MS);
    }).observe({ type: "resource" });
  }
  setTimeout(() => keep(forecastIcons().map((url) => location.origin + url)), ICONS_MS);
}
