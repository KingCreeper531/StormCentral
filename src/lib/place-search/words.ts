import { currentLang } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import type { NamingWords } from "./naming";

/** How this person reads "3 mi N of Norman, OK": in their distances and language. Never in the way of finding them: a browser that won't say its languages gets English. */
export function namingWords(): NamingWords {
  let spanish = false;
  try {
    spanish = currentLang() === "es";
  } catch {
    /* English */
  }
  return { metric: useAppStore.getState().units.distance === "km", spanish };
}
