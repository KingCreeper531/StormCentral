"use client";

import type { Forecast } from "@/lib/api/open-meteo";
import { worksOutDays } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { OutsideLink } from "../news/outside-link";
import { rich } from "./rich";

/**
 * What the credit under a forecast says, or null where it's not Open-Meteo's: Google's and the National Weather
 * Service's own have none. Its licence (CC BY 4.0) asks for a link, one to the licence, and to say what was changed.
 */
export function creditText(f: Forecast): string | null {
  if (f.source === "google" || f.source === "nws") return null;
  if (f.mixed) return "{openMeteo}, {licence}, with NOAA's National Blend; combined and adjusted by Storm Central.";
  // The day's chance of rain is worked out from the National Blend's hours.
  if (worksOutDays(f)) return "{openMeteo}, {licence}, with NOAA's National Blend; adjusted by Storm Central.";
  return "{openMeteo}, {licence}";
}

/** The links of Open-Meteo's credit. A finger's height to touch without moving the lines of small print apart. */
export function useCreditLinks(className?: string) {
  const t = useT();
  const link = cn("underline underline-offset-2 hover:text-ink pointer-coarse:py-3.5", className);
  return {
    openMeteo: (
      <OutsideLink href="https://open-meteo.com/" className={link}>
        {t("Weather data by Open-Meteo.com")}
      </OutsideLink>
    ),
    licence: (
      <OutsideLink href="https://creativecommons.org/licenses/by/4.0/" className={link}>
        CC BY 4.0
      </OutsideLink>
    ),
  };
}

export function ForecastCredit({ f, className }: { f: Forecast; className?: string }) {
  const t = useT();
  const links = useCreditLinks();
  const text = creditText(f);
  return text && <p className={cn("text-xs leading-[1.125rem] text-pretty text-ink-2", className)}>{rich(t(text), links)}</p>;
}
