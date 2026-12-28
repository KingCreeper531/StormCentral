import type { Translator } from "../i18n/core";
import { SURGE } from "./model";
import type { Near } from "./near";

const HEIGHT = {
  [SURGE.to3]: "Up to 3 feet of water above ground is possible here.",
  [SURGE.to6]: "Up to 3 to 6 feet of water above ground is possible here.",
  [SURGE.to9]: "Up to 6 to 9 feet of water above ground is possible here.",
  [SURGE.over9]: "More than 9 feet of water above ground is possible here.",
} as const;

/** What the forecast says of a place. Whatever it lacks is said as that: never as safe, never as dry. */
export function surgeWords({ loading, failed, published, near }: { loading: boolean; failed: boolean; published: boolean; near: Near | null }, t: Translator): { text: string; more?: string; height?: true } {
  if (near) {
    if (near.levee) return { text: t("Your place is behind a levee. The forecast doesn't say how high the water may get there."), more: t("Levees can break or be overtopped. Do what your local officials say.") };
    if (near.highest === SURGE.none || near.highest === SURGE.levee) return { text: t("The forecast map shows no water from the sea right around your place."), more: t("That doesn't mean it stays dry. The forecast can change, and less than 1 foot of water, rain floods and waves aren't on this map. Do what your local officials say.") };
    return { text: t(HEIGHT[near.highest]), more: t("There is a 1 in 10 chance of higher water. Waves and rain floods come on top."), height: true };
  }
  if (loading && !failed) return { text: t("Loading how high the water may get here…") };
  if (failed) return { text: t("How high the water may get here couldn't be loaded. Trying again."), more: t("The warning holds all the same.") };
  if (!published) return { text: t("The National Hurricane Center has no map yet of how high the water may get. Go by the warning.") };
  return { text: t("Loading how high the water may get here…") };
}
