/**
 * What somebody reads stays where it is while the page puts itself together anew around it: a warning comes or goes, and
 * Daily's opening, the map and the hours change places and heights. The browser's own way of holding a page still takes
 * hold of a part that moves itself, or that is made anew, and the page jumped by up to 600 px. Loads after the page.
 */

/** Nothing is held at the top, nor while the opening reaches this far down the screen: there the warning's own block has to be seen as it comes. */
const TOP_PX = 80;
const OPENING = 0.25;
/** The new parts come within this time: the map settles, the storm's times are there. */
const HOLD_MS = 2_500;
/** Where people read, as a part of the screen from its top; the next one where there's nothing to hold. */
const READ_AT = [0.4, 0.55, 0.3, 0.7];
const PART = "section, [data-block]";

/** What a part goes by when it's made anew: its block in the opening, its name, or its heading. */
const nameOf = (part: Element) =>
  part.getAttribute("data-block") ?? part.getAttribute("aria-label") ?? part.getAttribute("aria-labelledby") ?? part.querySelector("h2, h3, [role=heading]")?.textContent ?? null;

const topOf = (el: Element) => el.getBoundingClientRect().top;
const shows = (el: Element) => el.isConnected && el.getClientRects().length > 0 && !el.closest("[inert]");

/** What stands under the reader's eyes, from the smallest piece to the parts around it, each with where it is. */
function reading(main: Element) {
  const x = window.innerWidth * 0.6;
  for (const at of READ_AT) {
    const el = document.elementFromPoint(x, window.innerHeight * at);
    // A picture of the map is as tall as what it stands in, and says nothing of a line.
    const part = el && main.contains(el) && el.closest(PART);
    if (!el || !part) continue;
    const parts: { el: Element; top: number; name: string | null }[] = [{ el, top: topOf(el), name: null }];
    for (let p: Element | null | undefined = part; p && main.contains(p); p = p.parentElement?.closest(PART)) parts.push({ el: p, top: topOf(p), name: nameOf(p) });
    // Should all of it go: the parts below it, the nearest first.
    const later = [...main.querySelectorAll(PART)].filter((p) => topOf(p) > parts[1]!.top && !part.contains(p)).slice(0, 6);
    return [...parts, ...later.map((p) => ({ el: p, top: topOf(p), name: nameOf(p) }))];
  }
  return null;
}

/** Ends the hold that is on. */
let letGo = () => {};

/** Call it right before the page changes; what it gives back, right after. Null: nothing to hold. */
export function stayPut(): (() => void) | null {
  // One change after another: what is held now is where it should be.
  letGo();
  const main = document.querySelector("main");
  const opening = main?.querySelector("[data-block=lead]")?.getBoundingClientRect().bottom ?? 0;
  const held = main && window.scrollY > TOP_PX && opening < window.innerHeight * OPENING ? reading(main) : null;
  if (!main || !held) return null;
  const root = document.documentElement;
  const height = root.scrollHeight;
  return () => {
    const until = performance.now() + HOLD_MS;
    const { overflowAnchor, minHeight } = root.style;
    root.style.overflowAnchor = "none";
    // Shorter for a moment, the page would be pulled up.
    root.style.minHeight = `${height}px`;
    let frame = 0;
    let mine = window.scrollY;
    const put = () => {
      for (const { el, top, name } of held) {
        const now = shows(el) ? el : name && [...main.querySelectorAll(PART)].find((p) => nameOf(p) === name && shows(p));
        if (!now) continue;
        const by = topOf(now) - top;
        if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
        break;
      }
      mine = window.scrollY;
    };
    const EVENTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    // Whoever moves the page themselves has it from then on, the scroll bar and a screen reader too.
    const stop = () => {
      letGo = () => {};
      cancelAnimationFrame(frame);
      for (const e of EVENTS) window.removeEventListener(e, stop, true);
      Object.assign(root.style, { overflowAnchor, minHeight });
    };
    const again = () => {
      if (Math.abs(window.scrollY - mine) > 1) return stop();
      put();
      if (performance.now() < until) frame = requestAnimationFrame(again);
      else stop();
    };
    for (const e of EVENTS) window.addEventListener(e, stop, { capture: true, passive: true });
    letGo = stop;
    again();
  };
}
