/**
 * The app's own copies of answers, kept to have something at once and without a connection. They come again by
 * themselves; the forecast (app/providers.tsx) is the last to go.
 */
const COPIES = ["stormcentral:feed:", "stormcentral:queries"];

/** Writes to the site's storage. When that is full, the copies make room. Throws like the browser itself when there's still none. */
export function saveHere(key: string, text: string): void {
  for (const copies of COPIES) {
    try {
      return localStorage.setItem(key, text);
    } catch {
      for (const k of Object.keys(localStorage)) if (k.startsWith(copies)) localStorage.removeItem(k);
    }
  }
  localStorage.setItem(key, text);
}
