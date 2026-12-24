/** The waits between tries: soon again at first (a dropped connection), then every four seconds for as long as it takes. */
const WAITS_MS = [500, 1000, 2000, 4000];

/**
 * A `load` that doesn't give up, for code the app can't do without (the notification checks): a file that didn't come is
 * asked for again until it's there.
 */
export const untilThere =
  <T>(load: () => Promise<T>, wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms))) =>
  async (): Promise<T> => {
    for (let tries = 0; ; tries++) {
      try {
        return await load();
      } catch {
        await wait(WAITS_MS[Math.min(tries, WAITS_MS.length - 1)]!);
      }
    }
  };
