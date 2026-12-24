import { useEffect, useState } from "react";
import { isLoaded, preloadPart } from "@/hooks/use-part";
import { WORDS_AFTER_MS } from "@/lib/loading-words";
import { MODES, type ModeId } from "@/modes/registry";
import { MODE_CODE } from "./mode-parts";

/** Since when the page in front has been waiting to give way to a map (performance.now()). */
let since: number | null = null;
/** How long the map that takes a page's place still has until it should say that it's loading; null when none did. */
export const wordsLeft = (now: number) => (since == null ? null : Math.max(0, since + WORDS_AFTER_MS - now));

/** Whether the page in front stays while the next one's code comes in: a map without its code is an empty dark area. */
export const staysFor = (next: ModeId) => MODES[next].immersiveMap && !isLoaded(MODE_CODE[next]);

/**
 * The mode on screen. The button of the one that was pressed (`next`) lights up at once; when that is a map whose code
 * isn't here yet, the page in front stays, with its warnings, instead of a black area for a second. Not for long: then
 * the map's loading screen says what's going on. `open`: false while the app starts, where nothing is in front yet.
 */
export function useShownMode(next: ModeId, open: boolean): ModeId {
  const [shown, setShown] = useState(next);
  const stays = open && shown !== next && staysFor(next);
  if (!stays && shown !== next) setShown(next);
  useEffect(() => {
    if (!stays) return;
    let on = true;
    since = performance.now();
    const go = () => on && setShown(next);
    void preloadPart(MODE_CODE[next]).then(go);
    const timer = setTimeout(go, WORDS_AFTER_MS);
    return () => {
      on = false;
      clearTimeout(timer);
      // The loading screen has read it by then.
      setTimeout(() => (since = null));
    };
  }, [stays, next]);
  return stays ? shown : next;
}
