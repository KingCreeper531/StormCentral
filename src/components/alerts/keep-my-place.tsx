"use client";

import { useEffect } from "react";
import { useOutlineHere } from "@/hooks/use-in48";
import { NAMELESS } from "@/lib/nameless";
import { askUsOnly, useUsOnly } from "@/lib/native/us-only";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { NamesLater } from "../shell/names-later";
import { adoptPlace, keepMyPlace } from "./notify-me";
import { useOwnElsewhere, useOwnList } from "./own-list";

/**
 * Headless, beside the checks (./alert-checks) once the saved settings are read: makes a place one's own, the first after
 * warnings were turned on, and keeps it up to date. Its code comes a moment after theirs; until then the town on the screen
 * is watched, as before there was a place of one's own.
 */
export function KeepMyPlace() {
  const home = useMyPlaceStore((s) => s.home);
  const settings = useAlertsStore((s) => s.settings);
  const shown = useAppStore((s) => s.location);
  const outline = useOutlineHere();
  const usOnly = useUsOnly((s) => s.usOnly);
  // On every page: what is new there is told at once, and Daily shows it.
  useOwnList(useOwnElsewhere());
  useEffect(askUsOnly, []);
  useEffect(() => {
    // Not before it's known for which places notifications come here.
    if (usOnly == null) return;
    adoptPlace();
    keepMyPlace();
  }, [home, settings, shown, outline, usOnly]);

  // The phone's own goes on with it while another town is on the screen (else shell/location-follower does that), and gets its town's name.
  const follow = useAppStore((s) => s.followLocation) && settings.enabled && home?.source === "gps" && shown.source !== "gps";
  useEffect(() => {
    if (!follow || !("geolocation" in navigator)) return;
    let stop: (() => void) | null = () => {};
    void import("@/lib/follow-phone").then((m) => stop && (stop = m.followPhone()), () => {});
    return () => {
      stop?.();
      stop = null;
    };
  }, [follow]);
  return home?.name === NAMELESS && shown.name !== NAMELESS ? <NamesLater /> : null;
}
