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
/** Parts that moved nearly as far moved together. */
const SAME_PX = 4;
const PART = "section, [data-block]";

/** What a part goes by when it's made anew: its block in the opening, its name, or its heading. */
const nameOf = (part: Element) =>
  part.getAttribute("data-block") ?? part.getAttribute("aria-label") ?? part.getAttribute("aria-labelledby") ?? part.querySelector("h2, h3, [role=heading]")?.textContent ?? null;

const topOf = (el: Element) => el.getBoundingClientRect().top;
const shows = (el: Element) => el.isConnected && el.getClientRects().length > 0 && !el.closest("[inert]");

/** A part in sight before the change. */
interface Seen {
  part: Element;
  name: string | null;
  top: number;
  /** How much of the screen it filled, px². */
  size: number;
  /** What stood in the middle of it: a tall part may change above that. */
  piece: { el: Element; top: number } | null;
}

/** What stands before the reader's eyes, between the page's bars. */
function reading(main: Element): Seen[] {
  const style = getComputedStyle(document.documentElement);
  const [from, to] = [parseFloat(style.scrollPaddingTop) || 0, window.innerHeight - (parseFloat(style.scrollPaddingBottom) || 0)];
  return [...main.querySelectorAll(PART)].flatMap((part): Seen[] => {
    if (part.querySelector(PART)) return [];
    const r = part.getBoundingClientRect();
    const [left, right, top, bottom] = [Math.max(r.left, 0), Math.min(r.right, window.innerWidth), Math.max(r.top, from), Math.min(r.bottom, to)];
    if (right <= left || bottom <= top) return [];
    const el = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    return [{ part, name: nameOf(part), top: r.top, size: (right - left) * (bottom - top), piece: el && el !== part && part.contains(el) ? { el, top: topOf(el) } : null }];
  });
}

/**
 * How far the page has to go so that most of what was in sight is where it was. Parts change places: then not all of it
 * can stay, and each has a say by its size. One that is made anew goes by its name.
 */
export function wayBack(seen: readonly Pick<Seen, "size">[], movedBy: (one: number) => number | null): number {
  const votes: { by: number; size: number }[] = [];
  seen.forEach(({ size }, i) => {
    const by = movedBy(i);
    if (by == null) return;
    const same = votes.find((v) => Math.abs(v.by - by) <= SAME_PX);
    if (same) same.size += size;
    else votes.push({ by, size });
  });
  return votes.reduce((a, b) => (b.size > a.size || (b.size === a.size && Math.abs(b.by) < Math.abs(a.by)) ? b : a), { by: 0, size: 0 }).by;
}

/** Ends the hold that is on. */
let letGo = () => {};

/** Call it right before the page changes; what it gives back, right after. Null: nothing to hold. */
export function stayPut(): (() => void) | null {
  // One change after another: what is held now is where it should be.
  letGo();
  const main = document.querySelector("main");
  const opening = main?.querySelector("[data-block=lead]")?.getBoundingClientRect().bottom ?? 0;
  const held = main && window.scrollY > TOP_PX && opening < window.innerHeight * OPENING ? reading(main) : [];
  if (!main || !held.length) return null;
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
      const by = wayBack(held, (i) => {
        const one = held[i]!;
        if (!shows(one.part)) {
          const anew = one.name && [...main.querySelectorAll(PART)].find((p) => nameOf(p) === one.name && shows(p));
          if (!anew) return null;
          Object.assign(one, { part: anew, piece: null });
        }
        return one.piece && shows(one.piece.el) ? topOf(one.piece.el) - one.piece.top : topOf(one.part) - one.top;
      });
      if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: "instant" });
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
