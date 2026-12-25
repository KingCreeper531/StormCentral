import type { Translator } from "../i18n/core";
import type { FloodView } from "./view";
import { hasZone } from "./view-state";

const OTHERS = [
  ["levee", "Dashes: reduced risk behind a levee"],
  ["unknown", "Dots: FEMA has not worked out the risk"],
  ["none", "Crosses: FEMA has no digital map"],
] as const;

/** What the flood patterns in a clip mean: it goes where there's no key beside it. */
export function floodClipNote(view: FloodView | null, t: Translator): string[] {
  if (!view?.close) return [];
  const high = hasZone(view, "high");
  const others = OTHERS.filter(([zone]) => hasZone(view, zone)).map(([, words]) => t(words));
  return [
    ...(high ? [t("Stripes: high flood risk on FEMA's map, not today's flood")] : []),
    ...others,
    ...(view.failed !== "none" ? [t("Some flood zones didn't load.")] : []),
    ...(high || others.length ? [t("Flash floods happen outside these zones too")] : []),
  ];
}
