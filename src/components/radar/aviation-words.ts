import { HAZARD_LABELS, KIND_LABELS, type AviationAdvisory } from "@/lib/aviation";
import type { Translator } from "@/lib/i18n/core";

/** Title of an advisory: "Convective SIGMET · Thunderstorms". */
export const advisoryTitle = (a: Pick<AviationAdvisory, "kind" | "hazard">, t: Translator) => `${t(KIND_LABELS[a.kind])} · ${t(HAZARD_LABELS[a.hazard])}`;
