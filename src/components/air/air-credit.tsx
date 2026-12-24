"use client";

import { useFormat } from "@/hooks/use-format";
import type { AirNow } from "@/hooks/use-measured-air";
import type { PlaceZone } from "@/lib/clock";
import { useT } from "@/lib/i18n/use-t";
import { NEAR_KM, POLLUTANT_NAMES, type AirStation } from "@/lib/science/measured-air";
import { hourSpan } from "@/lib/weather/say-time";
import { rich } from "../daily/rich";
import { OutsideLink } from "../news/outside-link";

/** The model is named beside the station when it's this far off. */
const OFF = 25;

/**
 * Under the index: where it comes from. Of a station nearby: how far, which one, what of the air and when, two more on
 * request, and whose data it is, as AirNow asks. Else that it's a computer model's, and why.
 */
export function AirCredit({ air, zone }: { air: AirNow; zone: PlaceZone }) {
  const t = useT();
  const fmt = useFormat();
  const m = air.measured;
  if (!m)
    return (
      <p className="mt-2 text-sm leading-5 text-ink-2">
        {air.none
          ? t(air.none === "fine" ? "From a computer model. AirNow has no station for fine particles within {distance}." : "From a computer model. AirNow has no station within {distance}.", { distance: fmt.distanceKm(NEAR_KM) })
          : t("From a computer model.")}
      </p>
    );
  const when = (from: number) => hourSpan(zone, from * 1000, (from + 3600) * 1000, t);
  const row = (station: AirStation, aqi: number, from: number) => (
    <li key={station.id} className="flex items-baseline justify-between gap-3 border-t border-line py-2">
      <span className="min-w-0">
        <span className="block text-ink">{station.name}</span>
        <span className="note block">
          {t("{distance} away", { distance: fmt.distanceKm(station.km) })}, {when(from)}
        </span>
      </span>
      <span className="shrink-0 font-semibold text-ink tabular">{aqi}</span>
    </li>
  );
  const agencies = [...new Set([m.station, ...m.others.map((o) => o.station)].map((s) => s.agency).filter(Boolean))];
  return (
    <div className="mt-2 text-sm leading-5 text-ink-2">
      <p>
        {t("Measured {distance} away at {station}, {when}, the newest there is. Highest of what is measured nearby: {pollutant}.", {
          distance: fmt.distanceKm(m.station.km),
          station: m.station.name,
          when: when(m.from),
          pollutant: t(POLLUTANT_NAMES[m.pollutant]),
        })}
      </p>
      {air.model != null && Math.abs(air.model - m.aqi) >= OFF && (
        <p className="mt-1.5 text-ink">{t("The computer model says {n} for now.", { n: Math.round(air.model) })}</p>
      )}
      {m.others.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer py-1 font-semibold text-accent pointer-coarse:py-3">{t.plural(m.others.length, "One more station nearby", "{n} more stations nearby")}</summary>
          <ul>{m.others.map((o) => row(o.station, o.aqi, o.from))}</ul>
        </details>
      )}
      <p className="note mt-1.5">{rich(t("Preliminary data from {agencies} and {airnow}."), { agencies: agencies.join(", "), airnow: <OutsideLink href="https://www.airnow.gov/" className="underline underline-offset-2 hover:text-ink pointer-coarse:py-3.5">EPA AirNow</OutsideLink> })}</p>
    </div>
  );
}
