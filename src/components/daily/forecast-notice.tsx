"use client";

import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";

/** What a forecast has to say about itself: that it isn't from the usual source, and whose it is, or for which city. */
export function ForecastNotice({ f, className = "mb-2" }: { f: Pick<Forecast, "notice" | "city">; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const notice = f.city
    ? f.city.km < 2
      ? t("Open-Meteo isn't answering right now, so this is Environment Canada's forecast for {city}.", { city: f.city.name })
      : t("Open-Meteo isn't answering right now, so this is Environment Canada's forecast for {city}, {distance} away.", { city: f.city.name, distance: fmt.distanceKm(f.city.km) })
    : f.notice;
  return (
    notice && (
      <p role="status" className={cn("flex gap-2 border-l-2 border-caution pl-2.5 note text-ink", className)}>
        {notice}
      </p>
    )
  );
}
