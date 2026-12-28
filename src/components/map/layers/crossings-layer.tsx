"use client";

import { useEffect, useMemo } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { BESIDE, CROSSINGS_ZOOM, crossingsIn, crossingWords, inFloods, OFTEN, OFTEN_OR_NOT, touches } from "@/lib/water-marks/crossings";
import { isFlood } from "@/lib/surge/when";
import { crossingsState, setCrossingsShown, speaksOfRoads } from "@/lib/water-marks/shown";
import { useViewFrom, useWaterList, useWaterMarks } from "./use-water-marks";
import { WaterCard } from "./water-card";

/** A mark and a little room. */
const MARK_PX = 22;

/** Roads that go under water in floods, from zoom 11 and only inside an open flood warning or watch. The lists are only asked for when one of those touches the picture. `wet`: those, and coastal flood warnings, under which only the line beside the map speaks of roads. */
export function CrossingsLayer({ wet }: { wet: readonly WeatherAlert[] }) {
  const t = useT();
  const view = useViewFrom(CROSSINGS_ZOOM);
  const here = useMemo(() => (view ? wet.filter((a) => isFlood(a) && touches(a, view)) : []), [wet, view]);
  const coast = useMemo(() => !!view && wet.some((a) => !isFlood(a) && touches(a, view) && speaksOfRoads(a.description)), [wet, view]);
  const wanted = here.length > 0;
  const load = useMemo(() => (view && wanted ? () => crossingsIn(view) : null), [view, wanted]);
  const { list, failed } = useWaterList(load);
  const shown = useMemo(() => (list && view ? inFloods(list, here, view, view.pixel * MARK_PX) : []), [list, view, here]);
  const state = crossingsState({ wanted, coast, failed, marks: shown.length });
  useEffect(() => {
    setCrossingsShown(state);
    return () => setCrossingsShown("none");
  }, [state]);
  const [c, close] = useWaterMarks("crossing", CROSSINGS_ZOOM, shown);
  if (!c) return null;
  return (
    <WaterCard title={crossingWords(c, t)} onClose={close}>
      <p>
        {c.rate === OFTEN
          ? t("By the bridge inspectors' rating. Whether it is under water now isn't known here.")
          : c.rate === OFTEN_OR_NOT
            ? t("By the bridge inspectors' rating, which leaves open how often. Whether it is under water now isn't known here.")
            : c.rate === BESIDE
              ? t("By the bridge inspectors' rating about once in 3 to 10 years; the bridge itself stays above the water. Whether the road is under water now isn't known here.")
              : t("By the bridge inspectors' rating about once in 3 to 10 years. Whether it is under water now isn't known here.")}
      </p>
      <p className="text-ink">{t("A crossing without a mark can flood too. Turn around when there is water on the road.")}</p>
      <p className="text-xs">{t("US DOT bridge inventory, 2025")}</p>
    </WaterCard>
  );
}
