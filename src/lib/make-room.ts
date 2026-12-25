/**
 * Writes to the site's storage. When that is full, the app's own copies of answers make room, which come again by
 * themselves: the feeds' first (lib/feeds/cache.ts), then the forecast's (app/providers.tsx). Throws like the browser
 * itself when there's still none.
 */
export function saveHere(key: string, text: string): void {
  for (const copies of ["feed:", "queries", ""]) {
    try {
      return localStorage.setItem(key, text);
    } catch (err) {
      if (!copies) throw err;
      for (const k of Object.keys(localStorage)) if (k.startsWith("stormcentral:" + copies)) localStorage.removeItem(k);
    }
  }
}
