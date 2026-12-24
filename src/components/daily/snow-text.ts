"use client";

import { useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import type { Forecast } from "@/lib/api/open-meteo";
import { useT } from "@/lib/i18n/use-t";
import { snowRanges, type SnowRange } from "@/lib/snow";
import { besideWarnings } from "@/lib/snow-warning";

/** The snow of the coming days that no warning for the place says otherwise about. None while its warnings are still being asked for. */
export function useSnow(f: Forecast, now: number): SnowRange[] {
  const local = useLocalAlerts();
  const { here } = useKnownAlerts(local);
  return local.isLoading ? [] : besideWarnings(snowRanges(f, now), here, f);
}

/** Try-out: "?snow=b" says the likeliest amount first. One of the two goes. */
const likeliestFirst = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("snow") === "b";

/** "2 to 10 in of snow tomorrow", or "Up to 4 in of snow tomorrow" when it may be next to nothing. */
export function useSnowText() {
  const t = useT();
  const fmt = useFormat();
  return ({ from, to, amount }: SnowRange, day?: string) => {
    const s = fmt.snow(from, to);
    const range = s.from ? t("({from} to {to})", { from: s.from, to: s.high }) : t("(up to {to})", { to: s.high });
    const vars = { from: s.from ?? "", to: s.to, amount: fmt.snow(0, amount).to, range, day: day ?? "" };
    if (likeliestFirst()) return day ? t("About {amount} of snow {day} {range}", vars) : t("About {amount} of snow {range}", vars);
    if (day) return s.from ? t("{from} to {to} of snow {day}", vars) : t("Up to {to} of snow {day}", vars);
    return s.from ? t("{from} to {to} of snow", vars) : t("Up to {to} of snow", vars);
  };
}
