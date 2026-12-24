"use client";

import { useT } from "@/lib/i18n/use-t";
import { useOwnMap } from "@/store/own-map-store";
import { Toggle } from "../ui/misc";

/** Why it doesn't look like NOAA's map. */
const OWN_MAP_WHY = "It can look stronger than NOAA's map: it shows the lowest beam of one radar, where NOAA's mixes several radars and heights.";

/** Its switch in the radar's settings. */
export function OwnMapToggle({ checked, onChange, waiting }: { checked: boolean; onChange: (on: boolean) => void; waiting?: string | false }) {
  const t = useT();
  const missing = useOwnMap((s) => s.state === "missing");
  return (
    <div>
      <Toggle label={t("Our own radar map (Experiment)")} waiting={waiting || (missing && t("This server doesn't have it."))} checked={checked} onChange={onChange} />
      <p className="label">
        {t("Every radar's own scan, joined on your device: sharper once you zoom in. Where it can't see well, NOAA's map shows.")} {t(OWN_MAP_WHY)}
      </p>
    </div>
  );
}

/** The same, in the map's key. */
export function OwnMapNote() {
  const t = useT();
  return (
    <>
      {t("Our own radar map is an experiment. Where it can't see well, NOAA's map shows.")} {t(OWN_MAP_WHY)}
    </>
  );
}
