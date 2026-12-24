export interface OwnButtons {
  /** The picture has buttons of its own (one-window.tsx). */
  there: boolean;
  /** They show from the start, not only when someone asks for them. */
  open: boolean;
  /** The Pro view's panels leave room for the bar along the top. */
  room: boolean;
}

/**
 * When a picture has buttons of its own. One that belongs to controls in
 * another window is on air there: if they go quiet, nothing viewers see
 * changes by itself. Its buttons only come when someone moves the pointer
 * over it or taps it, and the panels only make room once it's been clicked.
 */
export function ownButtons({ linked, alone, fresh, used }: { /** Has controls in another window, by its address. */ linked: boolean; /** They aren't there, or there never were any. */ alone: boolean; /** Someone just went on air in this window. */ fresh: boolean; /** Someone clicked in it since it's alone. */ used: boolean }): OwnButtons {
  return { there: alone, open: alone && fresh, room: alone && (!linked || used) };
}
