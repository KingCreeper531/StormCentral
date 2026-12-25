"use client";

import { useLayoutEffect } from "react";
import { isExample } from "@/lib/first-visit";
import { watchesNowhere } from "@/lib/first-visit-room";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { usePlaceName } from "./place-header";
import { FOCUS_MS, toPlace } from "./to-place";

/** Whether notifications wait for somebody to say where they are: there's only the example, and nobody is told of its warnings. */
export function useWatchesNowhere(): boolean {
  const example = useAppStore((s) => isExample(s.location));
  const watched = useAppStore((s) => s.exampleWatched);
  return useAlertsStore((s) => watchesNowhere({ source: example ? "default" : "search" }, s, watched));
}

/** Whether the example's warnings are sent here: they were before it was called one. */
export const useExampleWatched = () => useAppStore((s) => s.exampleWatched && isExample(s.location));

/**
 * "Notifications need a place. Where are you?": the question opens the search, which has "Use my current location" too.
 * For whom the example's warnings go on: "Notifications are on for Norman, OK. Is this your place? Say where you are."
 */
export function NeedsPlace({ className }: { className?: string }) {
  const t = useT();
  const place = usePlaceName();
  const watched = useExampleWatched();
  // With a place it's gone, and the keyboard goes on at the place.
  useLayoutEffect(() => () => void setTimeout(toPlace, FOCUS_MS), []);
  return (
    <p className={cn("text-ink", className)}>
      {watched ? t("Notifications are on for {place}.", { place }) : t("Notifications need a place.")}{" "}
      <button type="button" onClick={() => useAppStore.getState().setPaletteOpen(true)} className="relative font-semibold underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']">
        {watched ? t("Is this your place? Say where you are.") : t("Where are you?")}
      </button>
    </p>
  );
}

/** The same beside the example's name, for whoever has notifications on. */
export function NeedsPlaceIfOn({ className }: { className?: string }) {
  const nowhere = useWatchesNowhere();
  const watched = useExampleWatched();
  const { enabled, watchCurrent } = useAlertsStore((s) => s.settings);
  return enabled && (nowhere || (watched && watchCurrent)) ? <NeedsPlace className={cn("text-base leading-[1.3125rem]", className)} /> : null;
}
