/** The map's area says "Loading map" once it takes longer than this, ms: usually the map is there in a moment. */
export const WORDS_AFTER_MS = 1_500;

/** And this long after that, ms, that it's no usual wait. A line that brings nothing at all never says so itself. */
export const SLOW_AFTER_MS = 6_500;
/** English; show with `t()`. Under "Loading map" (globals.css and MapLoading put it in the same place). */
export const SLOW_WORDS = "This is taking long. The connection may be weak.";

/**
 * How long from `now` (ms since the page was asked for) until it says so; less than 0 when it should have already. While the page opens (`opening`: what the head's
 * script shows is on screen, lib/opening-boot) that counts from the page's start: on a slow line the code alone takes seconds.
 */
export const wordsIn = (opening: boolean, now: number) => WORDS_AFTER_MS - (opening ? now : 0);
