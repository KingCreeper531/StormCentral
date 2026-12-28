"use client";

import { useMemo } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { CROSSINGS_ZOOM, crossingWords, inFloods, loadCrossings } from "@/lib/water-marks/crossings";
import { useViewFrom, useWaterList, useWaterMarks } from "./use-water-marks";
import { WaterCard } from "./water-card";

/** Roads that go under water in floods, from zoom 11 and only inside an open flood warning or watch (`floods`). */
export function CrossingsLayer({ floods }: { floods: readonly WeatherAlert[] }) {
  const t = useT();
  const view = useViewFrom(CROSSINGS_ZOOM);
  const all = useWaterList(loadCrossings, !!view);
  const shown = useMemo(() => (all && view ? inFloods(all, floods, view) : []), [all, view, floods]);
  const [c, close] = useWaterMarks("crossing", CROSSINGS_ZOOM, shown);
  if (!c) return null;
  return (
    <WaterCard title={crossingWords(c, t)} onClose={close}>
      <p>{c.often ? t("Bridge inspectors rate it as going under more often than every 3 years. Whether it is under water now isn't known here.") : t("Bridge inspectors rate it as going under every few years. Whether it is under water now isn't known here.")}</p>
      <p className="text-ink">{t("A crossing without a mark can flood too. Turn around when there is water on the road.")}</p>
      <p className="text-xs">{t("US DOT bridge inventory, 2025")}</p>
    </WaterCard>
  );
}
