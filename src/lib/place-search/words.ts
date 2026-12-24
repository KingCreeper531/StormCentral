import { currentLang } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import type { NamingWords } from "./naming";

/** How this person reads "3 mi N of Norman, OK": in their distances and language. */
export const namingWords = (): NamingWords => ({ metric: useAppStore.getState().units.distance === "km", spanish: currentLang() === "es" });
