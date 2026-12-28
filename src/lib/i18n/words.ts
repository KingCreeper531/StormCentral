/**
 * Gets the Spanish words when the page is to be in Spanish: they are 100 KB on the way here, a sixth of what the app
 * starts with, and most people never see one. Outside the page (the Android runner, the videos, tests) `./all` brings them.
 */
import { addWords, hasWords } from "./core";
import type { Lang } from "./lang";
import { askAgain } from "../until-there";

const told = new Set<() => void>();
let coming: Promise<void> | undefined;

/** Runs `fn` when a language's words have come in. Returns how to stop. */
export function onWords(fn: () => void) {
  told.add(fn);
  return () => void told.delete(fn);
}

/** Undefined when `lang` can be shown right now. The promise never fails: with no connection it ends too, and the words are asked for again later. */
export function loadWords(lang: Lang): Promise<void> | undefined {
  if (hasWords(lang)) return undefined;
  return (coming ??= import("./es").then(
    ({ ES, fillEs }) => {
      addWords("es", ES, fillEs);
      told.forEach((fn) => fn());
    },
    () => {
      coming = undefined;
      askAgain(() => void loadWords(lang));
    },
  ));
}
