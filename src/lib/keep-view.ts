/**
 * What a screen shows that neither its address nor the settings hold (the radar map's view, the open tab), kept for when
 * the page loads itself again for a newer version of the app (lib/newer-version.ts).
 */
const KEY = "stormcentral:view";
const SCROLL = "stormcentral:view-scroll";
/** Kept for the page that comes next, not for one opened later in the same tab. */
const FRESH_MS = 60_000;

let look: (() => object | null) | null = null;

/** For the screen that's open: `f` gives what it wants to have back, or null while somebody is in the middle of something. */
export function keepView(f: () => object | null): () => void {
  look = f;
  return () => {
    if (look === f) look = null;
  };
}

/** Puts away what's on the screen. False: not now. */
export function putView(): boolean {
  const view = look ? look() : {};
  if (!view) return false;
  sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), view }));
  sessionStorage.setItem(SCROLL, String(Math.round(window.scrollY)));
  return true;
}

let taken = false;
/** What was put away before the page loaded, once; null when there's nothing. */
export function takeView<T extends object>(): T | null {
  if (taken || typeof window === "undefined") return null;
  taken = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { at: number; view: T } | null;
    sessionStorage.removeItem(KEY);
    return saved && Math.abs(Date.now() - saved.at) < FRESH_MS ? saved.view : null;
  } catch {
    return null;
  }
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
