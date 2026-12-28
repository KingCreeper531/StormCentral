"use client";

import { CircleAlert } from "lucide-react";
import { useSyncExternalStore } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { damTalk } from "@/lib/water-marks/dams";
import { speaksOfIceJam } from "@/lib/water-marks/ice-jam";
import { crossingsShown, onCrossingsShown } from "@/lib/water-marks/shown";
import { cn } from "@/lib/utils";
import { GLYPHS } from "@/lib/map-glyphs";
import { SIGN_BLUE } from "../map/layers/water-sign";

/** Said without a tap wherever roads would be marked, also when none is: the ones without a mark would look safe. `variant` as in map-notes. */
export function RoadsNote({ variant = "card" }: { variant?: "card" | "line" | "key" }) {
  const t = useT();
  const shown = useSyncExternalStore(onCrossingsShown, crossingsShown, () => "none");
  if (shown === "none") return null;
  return (
    <div role="status" className={cn("flex items-start gap-1.5 text-ink", variant !== "line" && "overlay px-2.5 py-2 text-[0.6875rem] leading-[1.35]", variant === "card" && "w-64")}>
      {shown === "failed" ? (
        <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
      ) : (
        <span className="mt-px flex size-3.5 shrink-0 items-center justify-center rounded-[3px]" style={{ background: SIGN_BLUE }} aria-hidden>
          <svg viewBox="0 0 24 24" className="size-2.5" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round">
            {GLYPHS.flood.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </span>
      )}
      {shown === "failed" ? t("Roads that flood can't be shown right now. Turn around when there is water on the road.") : shown === "some" ? t("Only some roads that flood are marked. Turn around when there is water on the road.") : t("No road is marked here, but roads here can flood too. Turn around when there is water on the road.")}
    </div>
  );
}

/** What a flood warning says of a dam or levee in trouble, in its own words, and that it speaks of an ice jam, above its text. */
export function DamLine({ alert: a }: { alert: WeatherAlert }) {
  const t = useT();
  const talk = damTalk(`${a.headline ?? ""}\n\n${a.description}`);
  const line = "mt-2 text-sm leading-[1.375rem] font-medium break-words text-ink";
  return (
    <>
      {talk && (
        <p className={line}>
          {talk.other ? t("This warning says:") : t("This warning speaks of a dam or levee:")} <q lang="en">{talk.sentence}</q>
        </p>
      )}
      {speaksOfIceJam(a) && <p className={line}>{t("The warning speaks of an ice jam: the level can change fast.")}</p>}
    </>
  );
}
