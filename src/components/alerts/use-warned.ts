"use client";

import { useEffect, useRef, type RefObject } from "react";
import { useOutlineHere } from "@/hooks/use-in48";
import { warnedFor, warnedText } from "@/lib/alerting/warned-for";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { NAMELESS } from "@/lib/nameless";
import { useUsOnly } from "@/lib/native/us-only";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { noneCome } from "./notify-me";
import { useOwnList } from "./own-list";

/** Which places are watched now, and the sentence that says so (lib/alerting/warned-for). */
export function useWarned() {
  const t = useT();
  const settings = useAlertsStore((s) => s.settings);
  const saved = useAlertsStore((s) => s.places);
  const mine = useMyPlaceStore();
  const shown = useAppStore((s) => s.location);
  const exampleWatched = useAppStore((s) => s.exampleWatched);
  const usOnly = useUsOnly((s) => s.usOnly);
  useOutlineHere(); // a border town is known once it's there
  const which = warnedFor({ shown, example: isExample(shown), exampleWatched, settings, mine, saved }, (p) => noneCome(p, usOnly));
  const text = warnedText(which, t);
  // Not alone where nobody answers for it: it would say that all is well.
  const { failed, uncovered } = useOwnList(settings.enabled && which.own ? mine.home : undefined);
  const place = mine.home?.name === NAMELESS ? t("My location") : (mine.home?.name ?? "");
  const but = uncovered ? t("But the National Weather Service says that it doesn't warn for {place}.", { place }) : failed && t("But the warnings for {place} can't be checked right now, so one may be missing. Look at your weather service's website too.", { place });
  return { which, text: text && but ? `${text} ${but}` : text };
}

/** A link led to this part of the settings: it's shown, and the keyboard goes on there. The part may be there only after a moment. */
export function useArrival(ref: RefObject<HTMLElement | null>, hash: string, there = true, then?: () => void) {
  const latest = useRef(then);
  useEffect(() => {
    if (!there || window.location.hash !== hash) return;
    // Once: not again when the part is drawn anew.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    ref.current?.scrollIntoView({ block: "start" });
    ref.current?.focus({ preventScroll: true });
    latest.current?.();
  }, [ref, hash, there]);
}
