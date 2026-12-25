/** What only the map asks of the alerts (./alerts). */
import { alertCategory, inEffect, type AlertCategory, type Ending } from "./alerts";
import type { WeatherAlert } from "./api/types";

/**
 * Hazard-map polygons to draw next to the storm-based warnings: the kinds the
 * user picked, other countries' only when wanted (all of theirs when no kind is
 * picked beside them), and nothing the warnings feed already has (it carries
 * the full text).
 */
export function visibleHazards(hazards: readonly WeatherAlert[], warnings: readonly WeatherAlert[], kinds: readonly AlertCategory[], intl: boolean): WeatherAlert[] {
  const have = new Set(warnings.map((a) => a.id));
  const want = new Set(kinds);
  return hazards.filter(
    (a) => {
      const foreign = a.source === "eccc" || a.source === "dwd";
      if (!a.geometry || have.has(a.id) || (foreign && !intl)) return false;
      return want.has(a.category ?? alertCategory(a.event)) || (foreign && !want.size);
    },
  );
}

/**
 * The alerts in effect at a moment in the archive (`at`), or now (null). For a moment long ago no clock has a say
 * (`isPast`): by any of them every one of its warnings has ended.
 */
export function inEffectAt<T extends Ending>(alerts: T[], at: number | null, now: number): T[] {
  return at == null ? inEffect(alerts, now) : alerts.filter((a) => Date.parse(a.ends ?? a.expires) > at);
}
