/** The waits between tries: soon again at first (a dropped connection), then every four seconds for as long as it takes. */
const WAITS_MS = [500, 1000, 2000, 4000];

/** Without a connection: seldom, in case the device is wrong about having none. */
const OFFLINE_MS = 60_000;

/** When to ask again for a file that didn't come: after `ms`, without a connection as soon as it's back, or somebody comes back to the page. What's returned calls it off. */
export function askAgain(ask: () => void, ms: number): () => void {
  // The server and workers have no window.
  const offline = globalThis.navigator?.onLine === false;
  const off = () => {
    clearTimeout(timer);
    if (!offline) return;
    globalThis.removeEventListener("online", go);
    globalThis.document?.removeEventListener("visibilitychange", seen);
  };
  const go = () => {
    off();
    ask();
  };
  // Out of sleep the device may still say it has none.
  const seen = () => {
    if (!document.hidden) go();
  };
  const timer = setTimeout(go, offline ? OFFLINE_MS : ms);
  if (offline) {
    globalThis.addEventListener("online", go);
    globalThis.document?.addEventListener("visibilitychange", seen);
  }
  return off;
}

/**
 * A `load` that doesn't give up, for code the app can't do without (the notification checks): a file that didn't come is
 * asked for again until it's there.
 */
export const untilThere =
  <T>(load: () => Promise<T>, wait: (ms: number) => Promise<unknown> = (ms) => new Promise<void>((r) => void askAgain(r, ms))) =>
  async (): Promise<T> => {
    for (let tries = 0; ; tries++) {
      try {
        return await load();
      } catch {
        // The first tries after the connection is back come quickly again.
        if (globalThis.navigator?.onLine === false) tries = 0;
        await wait(WAITS_MS[Math.min(tries, WAITS_MS.length - 1)]!);
      }
    }
  };
