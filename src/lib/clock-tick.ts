/** What tells that the page is in front of someone again: back from another tab or app, from the back button, or from a locked phone. */
const BACK = ["pageshow", "focus"] as const;

/**
 * Calls `tick` every `intervalMs`, aligned to the interval. Timers stand still
 * while a phone sleeps, so it also ticks the moment the page is back: "checked
 * just now" must not stay for up to a minute after an hour in a pocket.
 */
export function startClock(tick: () => void, intervalMs: number): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    timer = setTimeout(run, intervalMs - (Date.now() % intervalMs));
  };
  const run = () => {
    clearTimeout(timer);
    tick();
    wait();
  };
  const seen = () => document.visibilityState === "visible" && run();
  wait();
  document.addEventListener("visibilitychange", seen);
  for (const e of BACK) window.addEventListener(e, seen);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
    for (const e of BACK) window.removeEventListener(e, seen);
  };
}
