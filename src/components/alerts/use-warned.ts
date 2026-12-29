"use client";

import { useEffect, useRef, type RefObject } from "react";
import { warnedFor, warnedText } from "@/lib/alerting/warned-for";
import { useT } from "@/lib/i18n/use-t";
import { NAMELESS } from "@/lib/nameless";
import { isSameSpot } from "@/lib/same-spot";
import { useAppStore } from "@/store/app-store";
import { useCanCome } from "./can-come";
import { useOwnList } from "./own-list";

/** Which places are watched now, and the sentence that says so (lib/alerting/warned-for). */
export function useWarned() {
  const t = useT();
  const { settings, saved, mine, shown, example, silent, notCovered, lacks } = useCanCome();
  const exampleWatched = useAppStore((s) => s.exampleWatched);
  const { home } = mine;
  const { failed, uncovered } = useOwnList(settings.enabled && settings.watchCurrent && home && !silent(home) ? home : undefined);
  const none = !!home && settings.watchCurrent && (uncovered || notCovered(home));
  const which = warnedFor({ shown, example, exampleWatched, settings, mine, saved }, (p) => silent(p) || (uncovered && isSameSpot(p, home!)));
  const sentence = (): string | null => {
    // Nothing comes at all: then no place is named, only what is missing.
    if (lacks === "blocked") return t("Notifications are blocked");
    if (lacks === "permission") return t("Waiting for you to allow notifications");
    if (lacks === "kinds") return t("You won't be notified of any warning: every kind is switched off.");
    const text = warnedText(which, t);
    const place = home?.name === NAMELESS ? t("My location") : (home?.name ?? "");
    if (none) return text ? `${text} ${t("But none come for {place}: the National Weather Service says that it doesn't warn there.", { place })}` : t("No warnings come for {place}: the National Weather Service says that it doesn't warn there.", { place });
    // Not alone where nobody answers for it: it would say that all is well.
    return text && failed ? `${text} ${t("But the warnings for {place} can't be checked right now, so one may be missing. Look at your weather service's website too.", { place })}` : text;
  };
  return { which, lacks, text: sentence() };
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
