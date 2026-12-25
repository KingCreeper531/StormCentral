import { forecastIcons } from "./weather/wmo";

/** On a weak line the page's own files and the warnings come first. */
const ICONS_MS = 25_000;

/**
 * On a first visit the app's files come past the service worker, which isn't there yet. It's told which ones the page has
 * loaded and keeps them, so that the app opens without our server from the next visit on (public/sw.js).
 * Then the icon of every weather, on later visits too: without a connection tomorrow's rain would have none if only the
 * sun had been shown until then. What's kept already isn't loaded again.
 */
export async function tellFiles(first: boolean): Promise<void> {
  const { active } = await navigator.serviceWorker.ready;
  if (first) active?.postMessage({ keep: performance.getEntriesByType("resource").map((e) => e.name) });
  setTimeout(() => active?.postMessage({ keep: forecastIcons().map((url) => location.origin + url) }), ICONS_MS);
}
