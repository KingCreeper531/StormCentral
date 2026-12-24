/** How long work goes on before the page may draw and answer a finger. The fullest squares take an old phone about 0.1 s. */
const TURN_MS = 8;

/** To await now and then during long work: goes on at once, or after the page had its turn. */
export function turns(): () => Promise<void> | undefined {
  let until = performance.now() + TURN_MS;
  return () => {
    if (performance.now() < until) return;
    return new Promise<void>((go) => setTimeout(go, 0)).then(() => void (until = performance.now() + TURN_MS));
  };
}

/** Every so many steps of a loop is often enough to look at the clock. */
export const EVERY = 1024;
