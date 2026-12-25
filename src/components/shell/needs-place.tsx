"use client";

import { useLayoutEffect } from "react";
import { isExample, watchesNowhere } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { FOCUS_MS, toPlace } from "./to-place";

/** Whether notifications wait for somebody to say where they are: there's only the example, and nobody is told of its warnings. */
export function useWatchesNowhere(): boolean {
  const example = useAppStore((s) => isExample(s.location));
  return useAlertsStore((s) => watchesNowhere({ source: example ? "default" : "search" }, s));
}

/** "Notifications need a place. Where are you?": the question opens the search, which has "Use my current location" too. */
export function NeedsPlace({ className }: { className?: string }) {
  const t = useT();
  // With a place it's gone, and the keyboard goes on at the place.
  useLayoutEffect(() => () => void setTimeout(toPlace, FOCUS_MS), []);
  return (
    <p className={cn("text-ink", className)}>
      {t("Notifications need a place.")}{" "}
      <button type="button" onClick={() => useAppStore.getState().setPaletteOpen(true)} className="relative font-semibold underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-3 before:content-['']">
        {t("Where are you?")}
      </button>
    </p>
  );
}

/** The same beside the example's name, for whoever has notifications on. */
export function NeedsPlaceIfOn({ className }: { className?: string }) {
  const nowhere = useWatchesNowhere();
  const on = useAlertsStore((s) => s.settings.enabled);
  return on && nowhere ? <NeedsPlace className={cn("text-base leading-[1.3125rem]", className)} /> : null;
}
