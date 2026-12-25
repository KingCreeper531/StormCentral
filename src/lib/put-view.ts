import { VIEW_KEY, viewNow } from "./keep-view";

const SCROLL = "stormcentral:view-scroll";

/** Puts away what's on the screen. False: not now. */
export function putView(): boolean {
  const view = viewNow();
  if (!view) return false;
  sessionStorage.setItem(VIEW_KEY, JSON.stringify({ at: Date.now(), view }));
  sessionStorage.setItem(SCROLL, String(Math.round(window.scrollY)));
  return true;
}

/** The page needs this long at most to be as tall again as it was. */
const TALL_MS = 4000;
/** Goes back to where the page was scrolled, as soon as it's tall enough. The browser itself tries that once, on a page that is still short. */
export function scrollBack(): void {
  let to = 0;
  try {
    to = Number(sessionStorage.getItem(SCROLL));
    sessionStorage.removeItem(SCROLL);
  } catch {
    return;
  }
  if (!(to > 0)) return;
  const until = performance.now() + TALL_MS;
  const moved = new AbortController();
  for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(type, () => moved.abort(), { signal: moved.signal, passive: true });
  const look = () => {
    if (moved.signal.aborted) return;
    const tall = document.documentElement.scrollHeight - window.innerHeight >= to;
    if (tall) window.scrollTo({ top: to, behavior: "instant" });
    if (tall || performance.now() > until) moved.abort();
    else setTimeout(look, 50);
  };
  look();
}
