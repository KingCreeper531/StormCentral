/** The waits between tries: soon again at first (a dropped connection), then every four seconds for as long as it takes. */
const WAITS_MS = [500, 1000, 2000, 4000];

/** Without a connection: seldom, in case the device is wrong about having none. */
const OFFLINE_WAIT_MS = 60_000;

/** Waits `ms`. While the device says it has no connection: until it has one again. */
function pause(ms: number): Promise<void> {
  return new Promise((done) => {
    if (navigator.onLine !== false) return void setTimeout(done, ms);
    const go = () => {
      clearTimeout(timer);
      window.removeEventListener("online", go);
      done();
    };
    const timer = setTimeout(go, OFFLINE_WAIT_MS);
    window.addEventListener("online", go);
  });
}

/**
 * A `load` that doesn't give up, for code the app can't do without (the notification checks): a file that didn't come is
 * asked for again until it's there.
 */
export const untilThere =
  <T>(load: () => Promise<T>, wait: (ms: number) => Promise<unknown> = pause) =>
  async (): Promise<T> => {
    for (let tries = 0; ; tries++) {
      try {
        return await load();
      } catch {
        // The first tries after the connection is back come quickly again.
        if (navigator.onLine === false) tries = 0;
        await wait(WAITS_MS[Math.min(tries, WAITS_MS.length - 1)]!);
      }
    }
  };
