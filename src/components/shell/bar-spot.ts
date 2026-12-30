import { useSyncExternalStore } from "react";

/**
 * Radar on a phone scrolls inside its page. There the slim bar of a warning stands in that (modes/severe-mode): fixed to the
 * window, a swipe on it moved nothing. The spot says itself when it comes and goes: looked for now and then, the bar was
 * away for up to half a second when the phone was turned.
 */
let spot: HTMLElement | null = null;
const told = new Set<() => void>();
const put = (el: HTMLElement | null) => {
  spot = el;
  for (const tell of told) tell();
};

/** The `ref` of the spot. While its page fades in or out (ui/swap-fade) it doesn't count: the bar would be faint with it. */
export function barSpot(el: HTMLElement | null) {
  if (!el) return;
  const view = el.closest("#main > *");
  let on = true;
  const away = () => void (spot === el && put(null)); // (The next page's can be there already.)
  const look = () => {
    if (view?.hasAttribute("data-leaving")) return away();
    const fades = view?.getAnimations() ?? [];
    if (!fades.length) return put(el);
    void Promise.allSettled(fades.map((f) => f.finished)).then(() => on && look());
  };
  look();
  // Heard before the page is painted anew.
  const watch = view && new MutationObserver(look);
  watch?.observe(view!, { attributeFilter: ["data-leaving"] });
  return () => {
    on = false;
    watch?.disconnect();
    away();
  };
}

export const subscribe = (tell: () => void) => {
  told.add(tell);
  return () => void told.delete(tell);
};
export const spotNow = () => spot;

/** Where it is now, or null; it changes before anything is painted without it. */
export const useBarSpot = () => useSyncExternalStore(subscribe, spotNow, () => null);
