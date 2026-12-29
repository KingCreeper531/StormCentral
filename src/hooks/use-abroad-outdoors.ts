import { useMemo } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import type { WorldPlaceNow } from "@/lib/world/answers";
import type { Danger, WorldWarning } from "@/lib/world/types";
import { levelOf, titleOf } from "@/lib/world/words";
import { formatters } from "@/lib/weather/units";
import { useAppStore } from "@/store/app-store";
import type { OpeningModel } from "./use-opening";
import { TOO_OLD_MS, useWorldPlace } from "./use-world-warnings";

/** Of these an hour outdoors isn't spoiled, or the forecast's own figures say it: as with the US's (lib/warned-hours). "Other" isn't among them: nobody can tell. */
const NOT_OUT_THERE = new Set<Danger>(["heat", "cold", "fog", "drought", "air", "fire", "avalanche"]);

/** Lightning over the water, or beside a drone, leaves no hour good, however mild the country calls it; nor do these two. */
const AT_ANY_LEVEL = new Set<Danger>(["thunderstorm", "tornado", "tsunami"]);
/** Also by the issuer's own name: Ecuador's "lluvia tormenta eléctrica" is one of rain by its code. */
const THUNDER = /thunder|lightning|gewitter|tormentas? el[eé]ctrica|orage|雷/i;

/**
 * One to stay off the water and out of the air for: orange or worse by the country's own level; where it gives none, whatever
 * its issuer doesn't call minor or moderate, for without a word nobody knows that it's harmless. One that may have been withdrawn counts as on.
 */
export const spoilsHours = (w: Pick<WorldWarning, "danger" | "level" | "severity" | "names">): boolean => AT_ANY_LEVEL.has(w.danger) || Object.values(w.names).some((name) => THUNDER.test(name)) || (!NOT_OUT_THERE.has(w.danger) && (w.level ? w.level.step >= 2 : !/^(?:Minor|Moderate)$/.test(w.severity)));

type Said = Pick<OpeningModel["say"], "t" | "units">;

/**
 * Such a warning in the shape lib/warned-hours knows, so that Angler and UAV judge an hour under it as under one of the
 * US's. For that alone: it goes into no list, onto no map and to no notification (docs/WORLD-WARNINGS.md).
 */
const standIn = (w: WorldWarning, issuer: string, { t, units }: Said) =>
  ({ id: w.id, event: [titleOf(w, t), levelOf(w, issuer, t), w.above != null && t("Only above {height}.", { height: formatters(units).height(w.above) }).slice(0, -1)].filter(Boolean).join(" · "), advice: { level: "orange" }, tags: [], headline: null, description: "", sent: w.sent, onset: w.begins ?? undefined, ends: w.ends, expires: "", severity: w.severity, source: "world", rank: 0 }) as unknown as WeatherAlert;

export const standIns = (data: Pick<WorldPlaceNow, "warnings" | "sources">, now: number, say: Said): WeatherAlert[] =>
  data.warnings.filter((w) => !w.near && !w.somewhere && spoilsHours(w) && !(w.ends && isPast(Date.parse(w.ends), now))).map((w) => standIn(w, data.sources.find((s) => s.id === w.source)?.issuer ?? "", say));

const NONE: WeatherAlert[] = [];
/** The place's alerts for a page that calls hours good: the US's and Canada's, and what another country has out there. */
export function useOutdoorAlerts({ opening, say }: OpeningModel): readonly WeatherAlert[] {
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, opening.world);
  const theirs = useMemo(() => (opening.world && data && say.now - trueTime(dataUpdatedAt) <= TOO_OLD_MS ? standIns(data, say.now, say) : NONE), [opening.world, data, dataUpdatedAt, say]);
  return useMemo(() => (theirs.length ? [...opening.alerts, ...theirs] : opening.alerts), [opening.alerts, theirs]);
}
