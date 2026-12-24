/** The map's area says "Loading map" once it takes longer than this, ms: usually the map is there in a moment. */
export const WORDS_AFTER_MS = 1_500;

/**
 * How long from `now` (ms since the page was asked for) until it says so. While the page opens (`opening`: what the head's
 * script shows is on screen, lib/opening-boot) that counts from the page's start: on a slow line the code alone takes seconds.
 */
export const wordsIn = (opening: boolean, now: number) => (opening ? Math.max(0, WORDS_AFTER_MS - now) : WORDS_AFTER_MS);
