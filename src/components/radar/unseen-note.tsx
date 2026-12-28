"use client";

import { CircleAlert } from "lucide-react";
import { useForecast } from "@/hooks/queries";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { seesLightning } from "@/lib/radar/beyond";
import { maySnow } from "@/lib/next-hour/words";
import { noRadarSees } from "@/lib/radar/unseen";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import type { RadarData } from "./use-radar-data";

/** Away from the place, whose temperature is known, it may be snow north of here in the cold months. */
const SNOW_LAT = 35;

/** On small phones the notes stand left of the place in the middle: over it they would hide it. */
const BESIDE = "max-[24rem]:max-w-[8.5rem]!";

/**
 * Where no radar looks: that it may rain there all the same, and a switch for what the satellites see, as far as those see
 * (the oval of their lightning is the smaller one). It speaks of the place, or of the middle or all
 * of the map (`none`) where that was dragged away. `past`: the one radar that was picked doesn't reach it; `far`: there is one,
 * too far away, which the map's own note says.
 */
export function UnseenNote({ data: d, eye, far, past, none }: { data: RadarData; eye: LatLon; far: boolean; past: boolean; none: boolean }) {
  const t = useT();
  const { satellite, showLightning, intlRadar } = d.layers;
  const here = eye.lat === d.loc.lat && eye.lon === d.loc.lon;
  const temp = useForecast().data?.current.temp;
  const snow = here && temp != null ? maySnow(temp, d.now) : eye.lat > SNOW_LAT && maySnow(null, d.now);
  const v = { place: d.placeName, radar: d.product.site?.icao ?? "" };
  const who =
    past
      ? here
        ? t("The radar {radar} doesn't reach {place}.", v)
        : t("The radar {radar} doesn't reach the middle of the map.", v)
      : here
        ? t("No radar sees {place}.", v)
        : none
          ? t("No radar sees this part of the map.")
          : t("No radar sees the middle of the map.");
  const off = !past && !intlRadar && !noRadarSees(eye, true);
  const on = satellite !== "off" && showLightning;
  return (
    <>
      {!far && (
        <p role="status" className={cn("overlay flex items-start gap-2 px-3 py-2 text-[min(0.75rem,16px)] leading-[1.33] text-ink-2", BESIDE)}>
          <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />
          <span className="min-[24.01rem]:hidden">{t("No radar here. It may rain.")}</span>
          <span className="max-[24rem]:hidden">{[who, snow ? t("It may rain or snow there all the same.") : t("It may rain there all the same."), off && t("Other countries' radar is switched off.")].filter(Boolean).join(" ")}</span>
        </p>
      )}
      {seesLightning(eye) && (
        <Button
          size="sm"
          variant={on ? "primary" : undefined}
          aria-pressed={on}
          className={cn("h-auto min-h-8 self-start whitespace-normal py-1 text-left pointer-coarse:min-h-11")}
          onClick={() => d.setRadar(on ? { satellite: "off", showLightning: false } : { satellite: satellite === "off" ? "infrared" : satellite, showLightning: true })}
        >
          {t("Clouds and lightning")}
        </Button>
      )}
    </>
  );
}
