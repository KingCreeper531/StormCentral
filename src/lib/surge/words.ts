import type { Translator } from "../i18n/core";
import { type Reach, SURGE } from "./model";
import type { Near } from "./near";

const FEET = { [SURGE.to3]: 3, [SURGE.to6]: 6, [SURGE.to9]: 9, [SURGE.over9]: 9 } as const;
const METERS = { 3: "0.9", 6: "1.8", 9: "2.7" } as const;
export const inMeters = (feet: 3 | 6 | 9, locale: string) => Number(METERS[feet]).toLocaleString(locale, { minimumFractionDigits: 1 });

export interface SurgeAt {
  loading: boolean;
  failed: boolean;
  /** Whether a map is of this place at all, and whether it's the map of the warning's own storm (model.ts `reachOf`). */
  reach: Reach;
  near: Near | null;
}

/**
 * What the forecast says of a place. "No water" is only said where the map can know it: it is the map of this warning's
 * storm, of this place, with data in it (`proveSurge`), and no ground beside a levee is near. Whatever is missing is said
 * as that, never as safe and never as dry.
 */
export function surgeWords({ loading, failed, reach, near }: SurgeAt, t: Translator, metric = false): { text: string; more?: string; height?: true } {
  if (loading && !failed) return { text: t("Loading how high the water may get here…") };
  if (failed) return { text: t("How high the water may get here couldn't be loaded. Trying again."), more: t("The warning holds all the same.") };
  if (reach === "none") return { text: t("The National Hurricane Center has no map yet of how high the water may get here. Go by the warning.") };
  if (!near) return { text: t("Loading how high the water may get here…") };
  const { highest, levee } = near;
  const nothing = highest === SURGE.none || highest === SURGE.levee;
  if (levee === "here" || (nothing && levee)) return { text: t("Your place is behind or beside a levee. The forecast doesn't say how high the water may get there."), more: t("Levees can break or be overtopped. Do what your local officials say.") };
  if (nothing) {
    const more = t("There is up to a 1 in 10 chance that it gets here all the same. Less than 1 foot of water, rain floods and waves aren't on this map. Go by the warning and what your local officials say.");
    return reach === "own" ? { text: t("The forecast map shows no water from the sea right around your place."), more } : { text: t("The forecast map can't tell for your place."), more: t("Go by the warning and what your local officials say.") };
  }
  const n = FEET[highest];
  const height = metric ? t("{n} feet ({m} m)", { n, m: inMeters(n, t.locale) }) : t("{n} feet", { n });
  return {
    text: highest === SURGE.over9 ? t("More than {height} of water above ground is possible here.", { height }) : t("Up to {height} of water above ground is possible here.", { height }),
    // Marco's map says nothing of the water that Laura brings two days later.
    more: reach === "own" ? t("There is a 1 in 10 chance of higher water. Waves and rain floods come on top.") : t("This may be another storm's map: the water can get much higher. Go by the warning."),
    height: true,
  };
}
