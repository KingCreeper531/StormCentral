import { useMemo } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import type { Translator } from "@/lib/i18n/core";
import type { WorldPlaceNow } from "@/lib/world/answers";
import type { Danger, WorldWarning } from "@/lib/world/types";
import { levelOf, titleOf } from "@/lib/world/words";
import { useAppStore } from "@/store/app-store";
import type { OpeningModel } from "./use-opening";
import { TOO_OLD_MS, useWorldPlace } from "./use-world-warnings";

/** Of these an hour outdoors isn't spoiled, or the forecast's own figures say it: as with the US's (lib/warned-hours). "Other" isn't among them: nobody can tell. */
const NOT_OUT_THERE = new Set<Danger>(["heat", "cold", "fog", "drought", "air", "fire", "avalanche"]);

/** One to stay off the water and out of the air for: orange or worse by the country's own level; where it gives none, "severe" or "extreme" by its issuer. One that may have been withdrawn counts as on. */
export const spoilsHours = (w: Pick<WorldWarning, "danger" | "level" | "severity">): boolean => !NOT_OUT_THERE.has(w.danger) && (w.level ? w.level.step >= 2 : /^(?:Severe|Extreme)$/.test(w.severity));

/**
 * Such a warning in the shape lib/warned-hours knows, so that Angler and UAV judge an hour under it as under one of the
 * US's. For that alone: it goes into no list, onto no map and to no notification (docs/WORLD-WARNINGS.md).
 */
const standIn = (w: WorldWarning, issuer: string, t: Translator) =>
  ({ id: w.id, event: [titleOf(w, t), levelOf(w, issuer, t)].filter(Boolean).join(" · "), advice: { level: "orange" }, tags: [], headline: null, description: "", sent: w.sent, onset: w.begins ?? undefined, ends: w.ends, expires: "", severity: w.severity, source: "world", rank: 0 }) as unknown as WeatherAlert;

export const standIns = (data: Pick<WorldPlaceNow, "warnings" | "sources">, now: number, t: Translator): WeatherAlert[] =>
  data.warnings.filter((w) => !w.near && !w.somewhere && spoilsHours(w) && !(w.ends && isPast(Date.parse(w.ends), now))).map((w) => standIn(w, data.sources.find((s) => s.id === w.source)?.issuer ?? "", t));

const NONE: WeatherAlert[] = [];
/** The place's alerts for a page that calls hours good: the US's and Canada's, and what another country has out there. */
export function useOutdoorAlerts({ opening, say }: OpeningModel): readonly WeatherAlert[] {
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, opening.world);
  const { now, t } = say;
  const theirs = useMemo(() => (opening.world && data && now - trueTime(dataUpdatedAt) <= TOO_OLD_MS ? standIns(data, now, t) : NONE), [opening.world, data, dataUpdatedAt, now, t]);
  return useMemo(() => (theirs.length ? [...opening.alerts, ...theirs] : opening.alerts), [opening.alerts, theirs]);
}
