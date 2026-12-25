/**
 * The room the pages about something else keep for the red warning's bar (components/shell/red-bar). It's remembered for
 * as long as the warning lasts, so the next page has it from its first moment (lib/opening-boot) and nothing on it moves.
 */
export const RED_ROOM_KEY = "stormcentral:red-room";
export interface RedRoom {
  /** The end of the warning, epoch ms. */
  until: number;
  px: number;
  lat: number;
  lon: number;
  /** The window's width it was measured at. */
  wide: number;
}

/** Null: there's none any more. */
export function rememberRoom(room: RedRoom | null) {
  try {
    if (room) window.localStorage.setItem(RED_ROOM_KEY, JSON.stringify(room));
    else window.localStorage.removeItem(RED_ROOM_KEY);
  } catch {
    /* site data is blocked: the page makes way when the bar comes */
  }
}

/** The page's room for the bar (subpage-shell). Someone who has scrolled goes on reading where they are; at the top the page makes way softly. `now`: the page has only just come, and hasn't been drawn. */
export function makeRoom(px: number, now = false) {
  const root = document.documentElement;
  const by = px - (parseFloat(root.style.getPropertyValue("--red-h")) || 0);
  if (!by) return;
  const scrolled = window.scrollY > 0;
  root.dataset.redMoves = scrolled || now ? "at-once" : "softly";
  root.style.setProperty("--red-h", `${px}px`);
  if (scrolled) window.scrollBy({ top: by, behavior: "instant" });
}

/** How high the bar is likely to be, before it has been measured: two lines on a phone. */
export const likelyRoom = (wide: number) => (wide < 640 ? 56 : 44);
