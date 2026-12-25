/** The search takes a moment to fade out, and on a busy phone a longer one. */
export const FOCUS_MS = 250;
const FOCUS_TRIES = 8;
/** The id of the question's heading (./place-question). */
export const PLACE_QUESTION = "place-question";

/** Answered, the question is gone and the keyboard would start over: it goes on at the place, where that can be changed later. */
export function toPlace(tries = FOCUS_TRIES) {
  if (document.getElementById(PLACE_QUESTION)) return;
  if (document.activeElement && document.activeElement !== document.body) return tries > 1 ? void setTimeout(toPlace, FOCUS_MS, tries - 1) : undefined;
  [...document.querySelectorAll<HTMLElement>("[data-place-search]")].find((b) => b.getClientRects().length > 0)?.focus({ preventScroll: true });
}
