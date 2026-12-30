/**
 * The slim bar of a warning (./warning-in-view) is fixed to the window, and Radar on a phone scrolls inside its page: a
 * swipe on the bar moved nothing. So the bar hands the finger on, and what it moves is only ever `scrollTop`. The browser
 * itself scrolls nothing then, and never takes a tap for the end of its own gliding.
 */

/** What a swipe on the bar moves: Radar's page while its panel is closed (modes/severe-mode), and not one that is fading away. */
const PAGE = "main [data-bar-moves]:not([data-leaving] *)";
/** From here on it's a swipe and no tap, px. Not less than what browsers still call a tap. */
const SWIPE_PX = 15;
/** The finger's speed is measured over this long, ms. */
const SPEED_MS = 80;
/** It runs out like this after the finger, ms; and no faster than this at first, px/ms. */
const SLOWS_MS = 160;
const FASTEST = 2.5;

let end: (() => void) | null = null;

/** A finger has come down on the bar. */
export function swipeOn(e: TouchEvent) {
  end?.();
  const page = document.querySelector<HTMLElement>(PAGE);
  const finger = e.touches[0];
  // Two fingers make the page larger, and in one made larger a finger moves the view.
  if (!page || !finger || e.touches.length > 1 || (window.visualViewport?.scale ?? 1) > 1.01) return;
  const it = e.target as EventTarget;
  let from: number | null = null;
  let at = page.scrollTop;
  let frame = 0;
  let last = [{ y: finger.clientY, time: e.timeStamp }];
  const start = finger.clientY;
  const go = (to: number) => {
    at = Math.max(0, Math.min(page.scrollHeight - page.clientHeight, to));
    page.scrollTop = at;
  };
  const move = (m: TouchEvent) => {
    const y = m.touches[0]!.clientY;
    if (from === null) {
      if (Math.abs(y - start) < SWIPE_PX) return;
      from = y;
    }
    go(at + from - y);
    from = y;
    last = [...last.filter((p) => m.timeStamp - p.time <= SPEED_MS), { y, time: m.timeStamp }];
  };
  const up = (u: TouchEvent) => {
    release();
    const [a, b] = [last[0]!, last.at(-1)!];
    if (from === null || u.type !== "touchend" || u.timeStamp - b.time > SPEED_MS || b.time <= a.time || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    let speed = Math.max(-FASTEST, Math.min(FASTEST, (a.y - b.y) / (b.time - a.time)));
    let before = performance.now();
    const step = () => {
      const now = performance.now();
      const ms = now - before;
      before = now;
      const was = at;
      // As far as it comes in that time while it slows down: a busy phone, or a locked one, can leave seconds between two pictures.
      go(at + speed * SLOWS_MS * (1 - Math.exp(-ms / SLOWS_MS)));
      speed *= Math.exp(-ms / SLOWS_MS);
      // Not on a page that has gone meanwhile, nor behind the panel.
      if (Math.abs(speed) < 0.03 || (ms > 0 && at === was) || !page.matches(PAGE)) return finish();
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  const release = () => {
    it.removeEventListener("touchmove", move as EventListener);
    it.removeEventListener("touchend", up as EventListener);
    it.removeEventListener("touchcancel", up as EventListener);
  };
  const finish = () => {
    release();
    cancelAnimationFrame(frame);
    document.removeEventListener("touchstart", finish, true);
    if (end === finish) end = null;
  };
  end = finish;
  // On what was touched itself: it goes on hearing the finger when the bar goes, as the warning's block comes in sight under it.
  it.addEventListener("touchmove", move as EventListener, { passive: true });
  it.addEventListener("touchend", up as EventListener);
  it.addEventListener("touchcancel", up as EventListener);
  // Any other touch ends it, a second finger's too. (Not this one, which may still be on its way here.)
  setTimeout(() => end === finish && document.addEventListener("touchstart", finish, { capture: true, passive: true }));
}
