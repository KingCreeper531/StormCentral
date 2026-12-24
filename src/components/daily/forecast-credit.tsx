"use client";

import type { Forecast } from "@/lib/api/open-meteo";
import { worksOutDays } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useOpenMeteoLinks } from "../ui/open-meteo-links";
import { rich } from "./rich";

/** The terms Environment Canada's data comes with. */
export const CANADA_LICENCE = "https://eccc-msc.github.io/open-data/en/licence/";

/**
 * What the credit under a forecast says, or null where nothing of it is Open-Meteo's: the National Weather Service's
 * own has none. Its licence (CC BY 4.0) asks for a link, one to the licence, and to say what was changed.
 */
export function creditText(f: Forecast): string | null {
  if (f.source === "nws") return null;
  if (f.source === "own") return "Storm Central's own forecast, made from NOAA's models.";
  if (f.source === "eccc") return "Data source: {canada} ({license})";
  // Google's lies over Open-Meteo's, which stays wherever Google has nothing (lib/google-weather).
  if (f.source === "google") return "Google's forecast, with gaps filled from {name}, {licence}";
  if (f.mixed) return "{openMeteo}, {licence}, with NOAA's National Blend; combined and adjusted by Storm Central.";
  // The day's chance of rain is worked out from the National Blend's hours.
  if (worksOutDays(f)) return "{openMeteo}, {licence}, with NOAA's National Blend; adjusted by Storm Central.";
  return "{openMeteo}, {licence}";
}

export function ForecastCredit({ f, className }: { f: Forecast; className?: string }) {
  const t = useT();
  const links = useOpenMeteoLinks();
  const text = creditText(f);
  const canada = f.city && (
    <a href={f.city.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      Environment and Climate Change Canada
    </a>
  );
  // Its licence asks for a link to it, where there's room for one.
  const license = f.city && (
    <a href={CANADA_LICENCE} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {t("license")}
    </a>
  );
  return text && <p className={cn("text-xs leading-[1.125rem] text-pretty text-ink-2", className)}>{rich(t(text), { ...links, canada, license })}</p>;
}
