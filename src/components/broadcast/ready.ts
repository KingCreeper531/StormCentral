"use client";

import { airTime } from "@/lib/broadcast/model";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { useBroadcastStore } from "@/store/broadcast-store";
import { useLoopMaybe } from "../radar/loop-context";
import { useAirShared } from "./air-shared";

export interface ReadyItem {
  id: "radar" | "warnings" | "place" | "size";
  state: "ok" | "wait" | "bad";
  label: string;
  value: string;
}

/** What has to be there for a picture nobody has to be ashamed of, and whether it is. */
export function useReady(): ReadyItem[] {
  const t = useT();
  const loop = useLoopMaybe()?.loop;
  const { state, warnings, timeZone } = useAirShared();
  const place = useAppStore((s) => s.location);
  const format = useBroadcastStore((s) => s.format);
  const newest = loop?.frames.reduce<number | null>((m, f) => (f.forecast || f.nowcast ? m : Math.max(m ?? 0, f.time)), null) ?? null;
  const town = t(place.name).split(",")[0]!;
  return [
    !loop
      ? { id: "radar", state: "ok", label: t("Radar is in the panels"), value: t("Pro panels") }
      : newest != null
        ? { id: "radar", state: "ok", label: t("Radar is in"), value: airTime(newest, timeZone, t) }
        : loop.unavailable === "nowhere"
          ? { id: "radar", state: "bad", label: t("No radar here"), value: "" }
        : loop.unavailable
          ? { id: "radar", state: "bad", label: t("No radar right now"), value: t("Trying again") }
          : { id: "radar", state: "wait", label: t("The radar is loading"), value: "" },
    state === "ready"
      ? { id: "warnings", state: "ok", label: t("Warnings checked"), value: warnings.length ? t("{n} now", { n: warnings.length }) : t("None now") }
      : state === "failed"
        ? { id: "warnings", state: "bad", label: t("Warnings couldn't be loaded"), value: t("Trying again") }
        : { id: "warnings", state: "wait", label: t("Warnings are loading"), value: "" },
    place.source === "default" ? { id: "place", state: "bad", label: t("Pick your place"), value: town } : { id: "place", state: "ok", label: t("Place set"), value: town },
    { id: "size", state: "ok", label: t("Picture size"), value: format === "tall" ? t("Vertical") : format === "wide" ? t("Wide") : t("Fits its window") },
  ];
}
