"use client";

import { useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { snowRanges, type SnowRange } from "@/lib/snow";
import { besideWarnings } from "@/lib/snow-warning";
import { formatters, type UnitPrefs } from "@/lib/weather/units";

/** The snow of the coming days that no warning for the place says otherwise about. None while its warnings are still being asked for. */
export function useSnow(f: Forecast, now: number): SnowRange[] {
  const local = useLocalAlerts();
  const { here } = useKnownAlerts(local);
  return local.isLoading ? [] : besideWarnings(snowRanges(f, now), here, f);
}

/** "About 7 in of snow tomorrow (2 to 10)", or "About 2 in of snow tomorrow (up to 4)" when it may be next to nothing. */
export function snowText({ from, to, amount }: SnowRange, t: Translator, units: UnitPrefs, day?: string): string {
  const { snow } = formatters(units);
  const [low, n, high] = [snow(from), snow(amount), snow(to)];
  const range = low > 0 ? t("({from} to {to})", { from: low, to: high }) : t("(up to {to})", { to: high });
  const when = day ? `${day} ${range}` : range;
  // In Spanish "about" goes with the unit and the number.
  if (units.precip !== "in") return t("About {n}\u00a0cm of snow {when}", { n, when });
  return n === 1 ? t("About 1\u00a0in of snow {when}", { when }) : t("About {n}\u00a0in of snow {when}", { n, when });
}

export function useSnowText() {
  const t = useT();
  const { units } = useFormat();
  return (range: SnowRange, day?: string) => snowText(range, t, units, day);
}
