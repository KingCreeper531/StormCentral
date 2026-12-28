/** The words around a list of the towns on a warned storm's path. Apart from path-words: only the warning's card needs them, which loads when it's opened. */
import type { Translator } from "./i18n/core";

/** Above a list of towns. */
export const townsIntro = (timed: boolean, t: Translator): string => (timed ? t("It can be there any minute. The times are for the middle of the storm.") : t("It can be there any minute."));

/** Beside every list of towns: even a much wider cone left out 3 of 10 that the storm reached. */
export const everywhere = (t: Translator): string => t("Everywhere in the warned area can be hit, not only in these places.");
