"use client";

import { useT } from "@/lib/i18n/use-t";
import { useOwnMap } from "@/store/own-map-store";
import { Toggle } from "../ui/toggle";

/** Why it doesn't look like NOAA's map. */
const OWN_MAP_WHY = "It can look stronger than NOAA's map: it shows the lowest beam of one radar, where NOAA's mixes several radars and heights. In our tests it was closer to what falls at the ground from October to April. From May to September NOAA's map shows: ours saw more of the rain where both paint as much, but NOAA's wider echo scored a little higher in the usual count.";

/** Its switches in the radar's settings. */
export function OwnMapToggle({ checked, move, onChange, waiting }: { checked: boolean; move: boolean; onChange: (change: { ownMap: boolean } | { ownMapMove: boolean }) => void; waiting?: string | false }) {
  const t = useT();
  const missing = useOwnMap((s) => s.state === "missing");
  return (
    <div>
      <Toggle label={t("Our own radar map (Experiment)")} waiting={waiting || (missing && t("This server doesn't have it."))} checked={checked} onChange={(ownMap) => onChange({ ownMap })} />
      <p className="label">
        {t("Every radar's own scan, joined on your device: sharper once you zoom in. Where it can't see well, NOAA's map shows.")} {t(OWN_MAP_WHY)}
      </p>
      {checked && (
        <>
          <Toggle label={t("Move storms to now")} checked={move} onChange={(ownMapMove) => onChange({ ownMapMove })} />
          <p className="label">
            {t("A radar needs a few minutes for its next look. Until then its last one moves along with the storms, all at the same speed. That's an estimate: storms can grow, shrink or turn on the way.")}
          </p>
        </>
      )}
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
