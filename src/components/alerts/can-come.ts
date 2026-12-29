"use client";

import { useQueries } from "@tanstack/react-query";
import { useOutlineHere } from "@/hooks/use-in48";
import { nobodyWarns } from "@/lib/abroad-words";
import { placesFor } from "@/lib/alerting/my-place";
import { ALERT_CATEGORIES, type AlertSettings, type SavedPlace } from "@/lib/alerting/types";
import { watchedPlaces, watchesNothing } from "@/lib/alerting/watch";
import { getJson, HttpError } from "@/lib/api/http";
import { warnedByCanada } from "@/lib/canada";
import { isExample } from "@/lib/first-visit";
import type { LatLon } from "@/lib/geo";
import { useUsOnly } from "@/lib/native/us-only";
import { in48 } from "@/lib/us-outline";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { noneCome } from "./notify-me";
import { usePermission, type Permission } from "./use-permission";

/** Why no warning can come on this device, whatever is watched. "unknown": the device hasn't said yet whether it allows them. */
export type Lacks = "off" | "unknown" | "permission" | "blocked" | "kinds" | null;

export function lacksOf(settings: Pick<AlertSettings, "enabled" | "categories">, perm: Permission): Lacks {
  if (!settings.enabled) return "off";
  if (perm === "unknown") return "unknown";
  if (perm !== "granted") return perm === "default" ? "permission" : "blocked";
  return ALERT_CATEGORIES.some((c) => settings.categories?.[c.id] !== false) ? null : "kinds";
}

const spot = (p: LatLon) => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
const HOUR_MS = 3_600_000;

/**
 * Those of the places where the weather service says that it doesn't warn. Asked only where that isn't clear, as off a
 * coast or on an island, and once an hour: it won't change.
 */
function useNotCovered(places: readonly LatLon[]): (p: LatLon) => boolean {
  const unsure = [...new Map(places.filter((p) => in48(p.lat, p.lon) === false && !warnedByCanada(p, null) && !nobodyWarns(p)).map((p) => [spot(p), p])).entries()];
  const answers = useQueries({
    queries: unsure.map(([at, p]) => ({
      queryKey: ["not-covered", at],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getJson(`/api/alerts?lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}`, { signal }).then(
          () => false,
          (err) => {
            if (err instanceof HttpError && err.status === 400) return true;
            throw err;
          },
        ),
      staleTime: HOUR_MS,
      gcTime: HOUR_MS,
    })),
  });
  const not = new Set(unsure.flatMap(([at], i) => (answers[i]?.data ? [at] : [])));
  return (p) => not.has(spot(p));
}

/**
 * Whether anything can come here at all, and for which places: what every sentence and sign about it goes by, so that
 * none promises a warning that the others know can't come.
 */
export function useCanCome() {
  const { settings, places: saved, rules, hydrated } = useAlertsStore();
  const mine = useMyPlaceStore();
  const shown = useAppStore((s) => s.location);
  const { native, perm } = usePermission();
  const usOnly = useUsOnly((s) => s.usOnly) ?? native;
  useOutlineHere(); // a border town is known once it's there
  const notCovered = useNotCovered([...saved, shown, ...(mine.home ? [mine.home] : [])]);
  /** No notifications come for it, whatever is on. */
  const silent = (p: LatLon) => noneCome(p, usOnly) || notCovered(p);
  const example = isExample(shown);
  const watched: SavedPlace[] = watchedPlaces({ settings, places: placesFor({ shown, example, exampleWatched: false, settings, mine, saved, rules: [] }).places }).filter((p) => !silent(p));
  const lacks = lacksOf(settings, perm);
  return { notCovered, hydrated, settings, saved, mine, shown, example, native, perm, silent, watched, lacks, /** On, and yet for no place. */ nothing: lacks === null && watchesNothing({ settings, watched, rules }) };
}
