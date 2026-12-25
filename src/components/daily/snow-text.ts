"use client";

import { useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { usePart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { snowRanges, WINTER, type SnowRange } from "@/lib/snow";
import { formatters, type UnitPrefs } from "@/lib/weather/units";

type Beside = typeof import("@/lib/snow-warning").besideWarnings;
/** What reads the amounts in an alert's words. Only beside a winter alert, so it comes with the first one. (`usePart` takes any code that loads.) */
export const loadBeside = () => import("@/lib/snow-warning").then((m) => m.besideWarnings as unknown as React.ComponentType);

/** The snow of the coming days that no warning for the place says otherwise about. None without a whole answer about its warnings: while they're asked for, when they can't be loaded, or when only the storm-based ones could (`partial`): winter warnings are for whole counties. Nor until the code is here that reads what a winter alert says. */
export function useSnow(f: Forecast, now: number): SnowRange[] {
  const local = useLocalAlerts();
  const { here } = useKnownAlerts(local);
  const ranges = !local.data || local.data.partial || local.data.unread ? [] : snowRanges(f, now);
  const winter = ranges.length > 0 && here.some((a) => WINTER.test(a.event));
  const { Part } = usePart(loadBeside, winter);
  return !winter ? ranges : Part ? (Part as unknown as Beside)(ranges, here, f) : [];
}

/** "About 7 in of snow tomorrow (2 to 10)", or "About 2 in of snow tomorrow (up to 4)" when it may be next to nothing. Beside an alert's own amount without our range: "5 to 9" there and "(2 to 10)" here would read as two forecasts. */
export function snowText({ from, to, amount, named }: SnowRange, t: Translator, units: UnitPrefs, day?: string): string {
  const { snow } = formatters(units);
  const [low, n, high] = [snow(from), snow(amount), snow(to)];
  const range = low > 0 ? t("({from} to {to})", { from: low, to: high }) : t("(up to {to})", { to: high });
  const when = [day, named ? null : range].filter(Boolean).join(" ");
  // In Spanish "about" goes with the unit and the number.
  const text = units.precip !== "in" ? t("About {n}\u00a0cm of snow {when}", { n, when }) : n === 1 ? t("About 1\u00a0in of snow {when}", { when }) : t("About {n}\u00a0in of snow {when}", { n, when });
  return text.trim();
}

export function useSnowText() {
  const t = useT();
  const { units } = useFormat();
  return (range: SnowRange, day?: string) => snowText(range, t, units, day);
}
