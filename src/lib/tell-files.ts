/**
 * On a first visit the app's files come past the service worker, which isn't there yet. It's told which ones the page has
 * loaded and keeps them, so that the app opens without our server from the next visit on (public/sw.js).
 */
export async function tellFiles(): Promise<void> {
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage({ keep: performance.getEntriesByType("resource").map((e) => e.name) });
}
