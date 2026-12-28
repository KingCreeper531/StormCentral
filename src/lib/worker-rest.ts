/** A worker with nothing to do goes after this long, and sooner once the page is out of sight. */
const IDLE_MS = 5 * 60_000;
const HIDDEN_MS = 60_000;

/**
 * Lets a worker go that nobody has asked for a while: what its programs once needed stays with it otherwise (a
 * WebAssembly memory never shrinks), and so does what it has thrown away (the browser hardly tidies up in a worker that
 * does nothing). Call `used` with every question and every answer. `end` stops the worker; `busy` says that it's at work.
 */
export function restWorker(end: () => void, busy: () => boolean): { used(): void; stop(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", used);
  };
  const used = () => {
    clearTimeout(timer);
    timer = setTimeout(() => (busy() ? used() : (stop(), end())), document.hidden ? HIDDEN_MS : IDLE_MS);
  };
  document.addEventListener("visibilitychange", used);
  used();
  return { used, stop };
}
